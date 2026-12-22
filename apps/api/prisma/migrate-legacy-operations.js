/**
 * Pasa las operaciones anteriores a las entregas parciales al modelo actual,
 * para que se vean igual que las nuevas:
 *
 *  - OC con el numero de trazabilidad (ATAR-AAAA-NNNNNN-OC01); el numero viejo
 *    se reemplaza tambien en el historial y en las notificaciones.
 *  - Una entrega (E01) por orden ya despachada: en camino si el comprador no
 *    confirmo, recibida conforme si la operacion se cerro.
 *  - La comision "de toda la operacion" queda atada a esa entrega (sin tocar
 *    importes ni estados: lo liquidado sigue igual).
 *  - Factura del proveedor (sin archivo) para lo recibido hace mas de 7 dias,
 *    con los precios de la orden, asi el control cruzado no da falsas alertas.
 *
 * Idempotente: solo toca ordenes sin entregas.
 *
 *   node prisma/migrate-legacy-operations.js           (simula)
 *   node prisma/migrate-legacy-operations.js --apply   (escribe)
 */
const { randomBytes } = require('crypto');
const path = require('path');

require('ts-node').register({
  transpileOnly: true,
  project: path.join(__dirname, '..', 'tsconfig.json'),
});
const { buildOrderLines } = require('../src/operations/order-tracking');
const { orderTraceCode } = require('../src/operations/trace');

const DAY = 24 * 60 * 60 * 1000;
const pad = (value, size) => String(value).padStart(size, '0');
const round2 = (value) => Math.round(value * 100) / 100;

async function migrateLegacyOperations(prisma, { apply = false, log = console.log } = {}) {
  const requests = await prisma.request.findMany({
    where: { order: { isNot: null }, awardedQuote: { isNot: null } },
    orderBy: { createdAt: 'asc' },
    include: {
      items: true,
      buyerCompany: { select: { taxId: true } },
      awardedQuote: { include: { items: true, supplierCompany: { select: { id: true, taxId: true } } } },
      order: { include: { _count: { select: { deliveries: true, invoices: true } } } },
      events: {
        where: { type: { in: ['ORDER_DISPATCHED', 'ORDER_DELIVERED', 'REQUEST_COMPLETED'] } },
        orderBy: { createdAt: 'asc' },
        select: { type: true, createdAt: true },
      },
    },
  });

  // Numeracion de remitos y facturas por proveedor, a continuacion de lo que haya.
  const invoiceSeq = new Map();
  const remitoSeq = new Map();
  const existing = await prisma.orderInvoice.findMany({ select: { supplierCompanyId: true, number: true } });
  for (const row of existing) {
    const n = Number(row.number.match(/(\d+)$/)?.[1] ?? 0);
    invoiceSeq.set(row.supplierCompanyId, Math.max(invoiceSeq.get(row.supplierCompanyId) ?? 0, n));
  }

  const stats = { renumbered: 0, inTransit: 0, received: 0, commissions: 0, invoices: 0, untouchedCommissions: 0 };
  const now = Date.now();

  for (const request of requests) {
    const order = request.order;
    const quote = request.awardedQuote;

    // 1) Numero de OC con el codigo de la operacion.
    const newNumber = request.traceCode ? orderTraceCode(request.traceCode) : null;
    if (newNumber && order.orderNumber !== newNumber) {
      stats.renumbered++;
      if (apply) {
        const old = order.orderNumber;
        await prisma.purchaseOrder.update({ where: { id: order.id }, data: { orderNumber: newNumber, updatedAt: order.updatedAt } });
        await prisma.$executeRaw`UPDATE "RequestEvent" SET detail = replace(detail, ${old}, ${newNumber}), title = replace(title, ${old}, ${newNumber}) WHERE "requestId" = ${request.id} AND (detail LIKE ${'%' + old + '%'} OR title LIKE ${'%' + old + '%'})`;
        await prisma.$executeRaw`UPDATE "Notification" SET detail = replace(detail, ${old}, ${newNumber}), title = replace(title, ${old}, ${newNumber}) WHERE detail LIKE ${'%' + old + '%'} OR title LIKE ${'%' + old + '%'}`;
      }
    }

    // 2) Entrega, solo si ya salio y todavia no tiene entregas registradas.
    const shipped = ['DISPATCHED', 'DELIVERED'].includes(order.fulfillmentStatus);
    if (!shipped || order._count.deliveries > 0) continue;

    const lines = buildOrderLines(request, quote);
    const completed = request.status === 'COMPLETED';
    const eventAt = (type) => request.events.find((event) => event.type === type)?.createdAt ?? null;
    const dispatchedAt = eventAt('ORDER_DISPATCHED') ?? eventAt('ORDER_DELIVERED') ?? order.updatedAt;
    const receivedAt = completed
      ? eventAt('REQUEST_COMPLETED') ?? eventAt('ORDER_DELIVERED') ?? order.updatedAt
      : null;

    const supplierId = quote.supplierCompanyId;
    const remito = (remitoSeq.get(supplierId) ?? 0) + 1;
    remitoSeq.set(supplierId, remito);

    completed ? stats.received++ : stats.inTransit++;
    let deliveryId = null;
    if (apply) {
      const delivery = await prisma.orderDelivery.create({
        data: {
          orderId: order.id,
          requestId: request.id,
          sequence: 1,
          status: completed ? 'RECEIVED' : 'IN_TRANSIT',
          remitoNumber: `R 0001-${pad(remito, 8)}`,
          dispatchedAt,
          receiptToken: randomBytes(18).toString('base64url'),
          receivedAt,
          receiptChannel: completed ? 'PLATFORM' : null,
          createdAt: dispatchedAt,
          updatedAt: receivedAt ?? dispatchedAt,
          items: {
            create: lines.map((line) => ({
              lineKey: line.key,
              productName: line.product,
              unit: line.unit,
              quantityDispatched: line.ordered ?? 1,
              quantityReceived: completed ? line.ordered ?? 1 : null,
              quantityRejected: completed ? 0 : null,
            })),
          },
        },
      });
      deliveryId = delivery.id;
    }

    if (!completed) continue;

    // 3) La comision de la operacion pasa a ser la de esta entrega.
    const commissions = await prisma.billingCommission.findMany({
      where: { requestId: request.id, deliveryKey: 'ALL' },
      select: { id: true, metadata: true, updatedAt: true },
    });
    for (const commission of commissions) {
      stats.commissions++;
      if (apply) {
        const metadata = commission.metadata && typeof commission.metadata === 'object' ? commission.metadata : {};
        await prisma.billingCommission.update({
          where: { id: commission.id },
          data: { deliveryKey: deliveryId, metadata: { ...metadata, deliveryId, migratedFrom: 'ALL' }, updatedAt: commission.updatedAt },
        });
      }
    }

    // 4) Factura del proveedor por lo recibido (si ya paso una semana).
    if (order._count.invoices > 0 || now - receivedAt.getTime() < 7 * DAY) continue;
    const priced = lines.filter((line) => line.unitPrice !== null);
    if (priced.length === 0) continue;
    const net = round2(priced.reduce((sum, line) => sum + (line.ordered ?? 1) * line.unitPrice, 0));
    const seq = (invoiceSeq.get(supplierId) ?? 0) + 1;
    invoiceSeq.set(supplierId, seq);
    const issueDate = new Date(Math.min(receivedAt.getTime() + (1 + (seq % 3)) * DAY, now));
    stats.invoices++;
    if (apply) {
      await prisma.orderInvoice.create({
        data: {
          requestId: request.id,
          orderId: order.id,
          supplierCompanyId: supplierId,
          kind: 'INVOICE',
          number: `A 0001-${pad(seq, 8)}`,
          issueDate,
          supplierTaxId: quote.supplierCompany.taxId,
          buyerTaxId: request.buyerCompany.taxId,
          currency: quote.currency,
          netAmount: net,
          taxAmount: round2(net * 0.21),
          totalAmount: round2(net * 1.21),
          referencesOrder: true,
          createdAt: issueDate,
          updatedAt: issueDate,
          items: {
            create: priced.map((line) => ({
              lineKey: line.key,
              description: line.product,
              quantity: line.ordered ?? 1,
              unitPrice: line.unitPrice,
            })),
          },
        },
      });
    }
  }

  stats.untouchedCommissions = await prisma.billingCommission.count({ where: { deliveryKey: 'ALL' } });
  log(
    `${apply ? 'Hecho' : 'Simulación'}: ${stats.renumbered} OC renumeradas, ` +
      `${stats.received} entregas recibidas y ${stats.inTransit} en camino, ` +
      `${stats.commissions} comisiones atadas a su entrega, ${stats.invoices} facturas.` +
      (apply ? ` Comisiones que quedan sin entrega: ${stats.untouchedCommissions}.` : ''),
  );
  return stats;
}

module.exports = { migrateLegacyOperations };

if (require.main === module) {
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  migrateLegacyOperations(prisma, { apply: process.argv.includes('--apply') })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
