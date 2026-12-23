/**
 * Prueba de punta a punta de los flujos de operación de ATAR (ver
 * docs/pruebas/casos-de-uso-operaciones.md). Usa empresas y cuentas de
 * prueba "QA" (no toca las de la demo) y la API real.
 *
 *   1) Levantar la API (npm run start:dev en apps/api, o la desplegada).
 *   2) node scripts/qa-flujos.js [--api=http://localhost:4000/api]
 *      node scripts/qa-flujos.js --limpiar   (borra todo lo de las empresas QA)
 *
 * Cada caso imprime OK / FALLA con el detalle y al final un resumen. Las
 * operaciones quedan en la base para poder revisarlas a mano con las cuentas QA.
 */
require('dotenv').config({ quiet: true });
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const API = (process.argv.find((arg) => arg.startsWith('--api=')) ?? '--api=http://localhost:4000/api').slice(6);
const PASSWORD = 'QaAtar2026!';

const QA = {
  buyer: { email: 'qa.comprador@atar.test', first: 'Carla', last: 'Compras', company: 'QA Comprador SA', type: 'BUYER', role: 'BUYER', taxId: '30-71234567-1' },
  supplier: { email: 'qa.proveedor@atar.test', first: 'Pedro', last: 'Proveedor', company: 'QA Proveedor SRL', type: 'SUPPLIER', role: 'SUPPLIER', taxId: '30-70000000-8' },
  supplier2: { email: 'qa.proveedor2@atar.test', first: 'Laura', last: 'Rival', company: 'QA Proveedor Dos SA', type: 'SUPPLIER', role: 'SUPPLIER' },
  seller: { email: 'qa.vendedor@atar.test', first: 'Victor', last: 'Vendedor' },
};

const round2 = (value) => Math.round(value * 100) / 100;
const results = [];
let current = null;

function check(label, condition, detail = '') {
  current.checks.push({ label, ok: Boolean(condition), detail });
  if (!condition) current.ok = false;
}

async function scenario(id, title, fn) {
  current = { id, title, ok: true, checks: [], error: null };
  try {
    await fn();
  } catch (error) {
    current.ok = false;
    current.error = error instanceof Error ? error.message : String(error);
  }
  results.push(current);
  const mark = current.ok ? 'OK   ' : 'FALLA';
  console.log(`\n[${mark}] ${id} — ${title}`);
  for (const c of current.checks) console.log(`   ${c.ok ? '✓' : '✗'} ${c.label}${c.detail ? ` (${c.detail})` : ''}`);
  if (current.error) console.log(`   ✗ Error: ${current.error}`);
}

// ------------------------------------------------------------------ HTTP

async function call(token, method, path, body, { expectError = false } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok && !expectError) {
    const message = data && typeof data === 'object' ? JSON.stringify(data.message ?? data) : text;
    throw new Error(`${method} ${path} → ${response.status}: ${message}`);
  }
  return expectError ? { status: response.status, data } : data;
}

async function login(email) {
  const data = await call(null, 'POST', '/auth/login', { email, password: PASSWORD });
  return data.accessToken;
}

// ----------------------------------------------------------------- setup

async function ensureAccounts() {
  const hash = await bcrypt.hash(PASSWORD, 10);
  const ids = {};
  for (const key of ['buyer', 'supplier', 'supplier2']) {
    const qa = QA[key];
    let user = await prisma.user.findUnique({ where: { email: qa.email }, include: { memberships: true } });
    if (!user) {
      await call(null, 'POST', '/auth/register', {
        email: qa.email, password: PASSWORD, firstName: qa.first, lastName: qa.last,
        companyName: qa.company, companyType: qa.type, role: qa.role, ...(qa.taxId ? { taxId: qa.taxId } : {}),
      });
      user = await prisma.user.findUnique({ where: { email: qa.email }, include: { memberships: true } });
    }
    ids[key] = { userId: user.id, companyId: user.memberships[0].companyId };
  }
  // El vendedor lo da de alta su empresa (en la app, con invitación); acá directo.
  let seller = await prisma.user.findUnique({ where: { email: QA.seller.email } });
  if (!seller) {
    seller = await prisma.user.create({
      data: { email: QA.seller.email, firstName: QA.seller.first, lastName: QA.seller.last, passwordHash: hash, status: 'ACTIVE' },
    });
  }
  const sellerMembership = await prisma.membership.findFirst({ where: { userId: seller.id, companyId: ids.supplier.companyId } });
  if (!sellerMembership) {
    await prisma.membership.create({ data: { userId: seller.id, companyId: ids.supplier.companyId, role: 'SELLER' } });
  }
  ids.seller = { userId: seller.id, companyId: ids.supplier.companyId };
  return ids;
}

/** Solicitud privada (solo la ven los proveedores QA) de 100 unidades. */
async function newRequest(tokens, ids, title, { suppliers = ['supplier'], quantity = 100 } = {}) {
  const request = await call(tokens.buyer, 'POST', '/requests', {
    title: `[QA] ${title}`,
    description: 'Prueba automática de flujos (QA).',
    category: 'bolsas',
    privateRequest: true,
    targetSupplierCompanyIds: suppliers.map((key) => ids[key].companyId),
    status: 'PUBLISHED',
    items: [{ productName: 'Bolsa de rafia 50x80', quantity, unit: 'unidades', specifications: 'Laminada, 2 colores' }],
  });
  // Con sus renglones (los ids hacen falta para cotizar y despachar).
  return prisma.request.findUnique({ where: { id: request.id }, include: { items: { orderBy: { position: 'asc' } } } });
}

async function quote(token, request, { net = 1000, paymentTerms = 'Contado', leadTimeDays = 10 } = {}) {
  const item = request.items[0];
  return call(token, 'POST', `/quotes/request/${request.id}`, {
    currency: 'ARS',
    leadTimeDays,
    paymentTerms,
    items: [{ requestItemId: item.id, unitPrice: net, availability: 'QUOTED' }],
  });
}

/** Adjudica, emite la OC y el proveedor la confirma. */
async function toConfirmedOrder(tokens, request, quoteId, confirmer = tokens.supplier) {
  await call(tokens.buyer, 'POST', `/requests/${request.id}/award`, { quoteId });
  await call(tokens.buyer, 'POST', `/requests/${request.id}/progress`, { action: 'ISSUE_ORDER' });
  await call(tokens.buyer, 'POST', `/requests/${request.id}/order`, { buyerOrderNumber: 'OC-QA-0001', promisedDate: new Date(Date.now() + 20 * 86400000).toISOString() });
  await call(confirmer, 'POST', `/requests/${request.id}/order/fulfillment`, { action: 'CONFIRM_ORDER' });
}

async function tracking(token, requestId) {
  return call(token, 'GET', `/operations/${requestId}/tracking`);
}

async function commissions(requestId) {
  const [atar, seller, quoteRow] = await Promise.all([
    prisma.billingCommission.findMany({ where: { requestId }, orderBy: { generatedAt: 'asc' } }),
    prisma.sellerCommission.findUnique({ where: { requestId } }),
    prisma.request.findUnique({ where: { id: requestId }, select: { awardedQuote: { include: { items: true } } } }),
  ]);
  const q = quoteRow.awardedQuote;
  return { atar, seller, net: q.items[0].netUnitPrice, gross: q.items[0].unitPrice, platform: q.platformFeePercent ?? 0, sellerPct: q.sellerFeePercent ?? 0, quote: q };
}

// ----------------------------------------------------------------- casos

async function main() {
  if (process.argv.includes('--limpiar')) return clean();
  console.log(`API: ${API}`);
  const ids = await ensureAccounts();
  const tokens = {
    buyer: await login(QA.buyer.email),
    supplier: await login(QA.supplier.email),
    supplier2: await login(QA.supplier2.email),
    seller: await login(QA.seller.email),
  };

  // Sin deudas viejas de una corrida anterior.
  await prisma.billingSettlement.updateMany({ where: { companyId: ids.supplier.companyId, documentNumber: { startsWith: 'QA-' } }, data: { status: 'VOID' } });

  await scenario('C01', 'Contado: dos cotizaciones, se elige una, entrega total y confirmación en la plataforma', async () => {
    const request = await newRequest(tokens, ids, 'Contado – entrega total', { suppliers: ['supplier', 'supplier2'] });
    check('La solicitud tiene código de operación ATAR', /^ATAR-\d{4}-\d{6}$/.test(request.traceCode ?? ''), request.traceCode);
    const mine = await quote(tokens.seller, request, { net: 1000, paymentTerms: 'Contado' });
    const rival = await quote(tokens.supplier2, request, { net: 1200, paymentTerms: 'Contado' });
    await toConfirmedOrder(tokens, request, mine.id);
    const rivalAfter = await prisma.quote.findUnique({ where: { id: rival.id } });
    check('La cotización no elegida queda rechazada', rivalAfter.status === 'REJECTED', rivalAfter.status);
    const order = await prisma.purchaseOrder.findUnique({ where: { requestId: request.id } });
    check('La OC lleva el número de trazabilidad -OC01', order.orderNumber === `${request.traceCode}-OC01`, order.orderNumber);
    check('Se guarda el número de OC del comprador aparte', order.buyerOrderNumber === 'OC-QA-0001');

    const created = await call(tokens.supplier, 'POST', `/operations/${request.id}/deliveries`, { items: [{ lineKey: request.items[0].id, quantity: 100 }], remitoNumber: 'R 0001-00000101' });
    const delivery = created.tracking.deliveries[0];
    check('La entrega E01 queda en camino', delivery.status === 'IN_TRANSIT' && delivery.code.endsWith('-OC01-E01'), delivery.code);
    await call(tokens.buyer, 'POST', `/operations/deliveries/${delivery.id}/receipt`, { outcome: 'OK' });
    const t = await tracking(tokens.buyer, request.id);
    check('Avance 100% y operación completa', t.percent === 100 && t.state === 'COMPLETED', `${t.percent}% ${t.state}`);
    const r = await prisma.request.findUnique({ where: { id: request.id } });
    check('La solicitud pasa a COMPLETED', r.status === 'COMPLETED', r.status);
    const c = await commissions(request.id);
    const expected = round2(100 * c.net * c.platform / 100);
    check('Comisión ATAR de la entrega = 100 × neto × % ATAR', c.atar.length === 1 && Math.abs(c.atar[0].commissionAmount - expected) < 0.02, `${c.atar[0]?.commissionAmount} vs ${expected}`);
    check('El precio al cliente incluye la comisión (bruto > neto)', c.gross > c.net, `bruto ${c.gross} / neto ${c.net}`);
    check('Comisión del vendedor sobre lo recibido', c.seller && Math.abs(c.seller.amount - round2(100 * c.net * c.sellerPct / 100)) < 0.02, `${c.seller?.amount} (${c.sellerPct}%)`);
    check('El comprador no ve el precio neto', t.lines[0].netUnitPrice === undefined);
    current.ref = request.traceCode;
  });

  await scenario('C02', '30 días: recibo parcial 80 de 100 por el enlace/QR y después el saldo', async () => {
    const request = await newRequest(tokens, ids, '30 días – parcial 80 + 20');
    const q = await quote(tokens.seller, request, { net: 500, paymentTerms: '30 días fecha factura' });
    await toConfirmedOrder(tokens, request, q.id);
    const line = request.items[0].id;
    const first = await call(tokens.supplier, 'POST', `/operations/${request.id}/deliveries`, { items: [{ lineKey: line, quantity: 80 }], remitoNumber: 'R 0001-00000201' });
    const e01 = first.tracking.deliveries[0];
    const publicView = await call(null, 'GET', `/public/receipts/${e01.receiptToken}`);
    check('El enlace público muestra la entrega sin usuario', publicView && JSON.stringify(publicView).includes('80'));
    const bad = await call(null, 'POST', `/public/receipts/${e01.receiptToken}`, { outcome: 'OK' }, { expectError: true });
    check('Por el enlace pide nombre y DNI', bad.status === 400, `HTTP ${bad.status}`);
    await call(null, 'POST', `/public/receipts/${e01.receiptToken}`, { outcome: 'OK', receiverName: 'Juan Depósito', receiverDni: '30111222' });
    let t = await tracking(tokens.buyer, request.id);
    check('Avance 80% y estado entrega parcial', t.percent === 80 && t.state === 'PARTIAL', `${t.percent}% ${t.state}`);
    check('Quedan 20 pendientes', t.lines[0].pending === 20, String(t.lines[0].pending));
    let c = await commissions(request.id);
    check('Comisión ATAR solo por las 80 recibidas', c.atar.length === 1 && Math.abs(c.atar[0].commissionAmount - round2(80 * c.net * c.platform / 100)) < 0.02, `${c.atar[0]?.commissionAmount}`);
    check('Todavía sin comisión del vendedor (operación abierta)', !c.seller);
    const again = await call(null, 'POST', `/public/receipts/${e01.receiptToken}`, { outcome: 'OK', receiverName: 'Otro', receiverDni: '30111222' }, { expectError: true });
    check('El enlace no se puede volver a usar', again.status >= 400, `HTTP ${again.status}`);

    const second = await call(tokens.supplier, 'POST', `/operations/${request.id}/deliveries`, { items: [{ lineKey: line, quantity: 20 }], remitoNumber: 'R 0001-00000202' });
    const e02 = second.tracking.deliveries.find((d) => d.sequence === 2);
    await call(tokens.buyer, 'POST', `/operations/deliveries/${e02.id}/receipt`, { outcome: 'OK' });
    t = await tracking(tokens.buyer, request.id);
    c = await commissions(request.id);
    check('Con el saldo: 100% y completa', t.percent === 100 && t.state === 'COMPLETED');
    check('Dos comisiones ATAR (una por entrega) que suman 100 unidades', c.atar.length === 2 && Math.abs(c.atar.reduce((s, x) => s + x.commissionAmount, 0) - round2(100 * c.net * c.platform / 100)) < 0.03);
    check('La comisión se genera en el mes de la recepción, no a 30 días', c.atar.every((x) => x.generatedAt.getMonth() === new Date().getMonth()));
    check('Comisión del vendedor sobre las 100', c.seller && Math.abs(c.seller.baseAmount - 100 * c.net) < 0.5, `${c.seller?.baseAmount}`);
  });

  await scenario('C03', '60 días: llegan 80 de 100 (faltan 20) y el comprador cierra con saldo pendiente', async () => {
    const request = await newRequest(tokens, ids, '60 días – faltante y cierre');
    const q = await quote(tokens.seller, request, { net: 800, paymentTerms: '60 días' });
    await toConfirmedOrder(tokens, request, q.id);
    const line = request.items[0].id;
    const created = await call(tokens.supplier, 'POST', `/operations/${request.id}/deliveries`, { items: [{ lineKey: line, quantity: 100 }], remitoNumber: 'R 0001-00000301' });
    const e01 = created.tracking.deliveries[0];
    await call(tokens.buyer, 'POST', `/operations/deliveries/${e01.id}/receipt`, { outcome: 'DIFFERENCES', items: [{ lineKey: line, received: 80, rejected: 0 }], notes: 'Llegaron 80, faltan 20 bultos' });
    let t = await tracking(tokens.buyer, request.id);
    check('Recibida con diferencias, faltante 20', t.deliveries[0].status === 'RECEIVED_WITH_DIFFERENCES' && t.lines[0].missing === 20, `faltan ${t.lines[0].missing}`);
    check('Alerta de faltante', t.alerts?.some((a) => a.code === 'DELIVERY_SHORT') ?? true);
    let c = await commissions(request.id);
    check('Comisión ATAR sobre 80', Math.abs(c.atar[0].commissionAmount - round2(80 * c.net * c.platform / 100)) < 0.02, `${c.atar[0]?.commissionAmount}`);
    await call(tokens.buyer, 'POST', `/operations/${request.id}/close`, { reason: 'El cliente no necesita el saldo' });
    t = await tracking(tokens.buyer, request.id);
    c = await commissions(request.id);
    const r = await prisma.request.findUnique({ where: { id: request.id } });
    check('Cerrada: la operación queda completa', r.status === 'COMPLETED', r.status);
    check('Comisión del vendedor sobre 80 (no sobre 100)', c.seller && Math.abs(c.seller.baseAmount - 80 * c.net) < 0.5, `${c.seller?.baseAmount}`);
  });

  await scenario('C04', '90 días: entrega rechazada y reenvío', async () => {
    const request = await newRequest(tokens, ids, '90 días – rechazo y reenvío');
    const q = await quote(tokens.supplier, request, { net: 300, paymentTerms: '90 días' });
    await toConfirmedOrder(tokens, request, q.id);
    const line = request.items[0].id;
    const created = await call(tokens.supplier, 'POST', `/operations/${request.id}/deliveries`, { items: [{ lineKey: line, quantity: 100 }], remitoNumber: 'R 0001-00000401' });
    await call(tokens.buyer, 'POST', `/operations/deliveries/${created.tracking.deliveries[0].id}/receipt`, { outcome: 'REJECTED', notes: 'Medidas equivocadas' });
    let t = await tracking(tokens.buyer, request.id);
    let c = await commissions(request.id);
    check('Rechazada: lo rechazado vuelve al saldo (100 pendientes)', t.lines[0].pending === 100, String(t.lines[0].pending));
    check('Sin comisión por lo rechazado', c.atar.every((x) => x.status === 'VOID' || x.commissionAmount === 0), c.atar.map((x) => `${x.status}:${x.commissionAmount}`).join(', ') || 'sin comisiones');
    const again = await call(tokens.supplier, 'POST', `/operations/${request.id}/deliveries`, { items: [{ lineKey: line, quantity: 100 }], remitoNumber: 'R 0001-00000402' });
    const e02 = again.tracking.deliveries.find((d) => d.sequence === 2);
    await call(tokens.buyer, 'POST', `/operations/deliveries/${e02.id}/receipt`, { outcome: 'OK' });
    t = await tracking(tokens.buyer, request.id);
    c = await commissions(request.id);
    const live = c.atar.filter((x) => x.status !== 'VOID');
    check('El reenvío completa la operación', t.state === 'COMPLETED');
    check('Comisión ATAR solo por la entrega aceptada', live.length === 1 && Math.abs(live[0].commissionAmount - round2(100 * c.net * c.platform / 100)) < 0.02);
    check('Sin vendedor: no hay comisión de vendedor', !c.seller || c.seller.amount === 0);
  });

  await scenario('C05', 'Factura del proveedor: correcta, con precio distinto y duplicada', async () => {
    const request = await newRequest(tokens, ids, 'Factura – controles');
    const q = await quote(tokens.seller, request, { net: 1000 });
    await toConfirmedOrder(tokens, request, q.id);
    const line = request.items[0].id;
    const created = await call(tokens.supplier, 'POST', `/operations/${request.id}/deliveries`, { items: [{ lineKey: line, quantity: 100 }] });
    await call(tokens.buyer, 'POST', `/operations/deliveries/${created.tracking.deliveries[0].id}/receipt`, { outcome: 'OK' });
    const c = await commissions(request.id);
    const gross = c.gross;
    const invoice = (number, unitPrice, extra = {}) => ({
      kind: 'INVOICE', number, currency: 'ARS', netAmount: round2(100 * unitPrice), taxAmount: round2(100 * unitPrice * 0.21),
      totalAmount: round2(100 * unitPrice * 1.21), referencesOrder: true, supplierTaxId: QA.supplier.taxId, buyerTaxId: QA.buyer.taxId,
      items: [{ lineKey: line, description: 'Bolsa de rafia 50x80', quantity: 100, unitPrice }], ...extra,
    });
    const stamp = Date.now().toString().slice(-6);
    await call(tokens.supplier, 'POST', `/operations/${request.id}/invoices`, invoice(`A 0001-${stamp}01`, gross));
    let t = await tracking(tokens.supplier, request.id);
    check('Factura con los precios de la orden: sin alertas de factura', !t.alerts.some((a) => a.code.startsWith('INVOICE')), t.alerts.map((a) => a.code).join(', ') || 'ninguna');
    const dup = await call(tokens.supplier, 'POST', `/operations/${request.id}/invoices`, invoice(`A 0001-${stamp}01`, gross), { expectError: true });
    check('Factura duplicada (mismo número): rechazada', dup.status === 409, `HTTP ${dup.status}`);
    await call(tokens.supplier, 'POST', `/operations/${request.id}/invoices`, invoice(`A 0001-${stamp}02`, round2(gross * 1.1), { referencesOrder: false }));
    t = await tracking(tokens.supplier, request.id);
    const codes = t.alerts.map((a) => a.code);
    check('Precio distinto al de la orden: alerta', codes.includes('INVOICE_PRICE'), codes.join(', '));
    check('Facturado de más: alerta', codes.includes('INVOICED_OVER_RECEIVED'));
    check('Sin referencia ATAR: alerta', codes.includes('INVOICE_NO_REFERENCE'));
    const after = await commissions(request.id);
    check('La factura no cambia la comisión (se cobra sobre lo recibido)', Math.abs(after.atar[0].commissionAmount - c.atar[0].commissionAmount) < 0.001);
  });

  await scenario('C06', 'Proveedor que no paga: liquidación vencida hace más de 30 días bloquea cotizaciones nuevas', async () => {
    const request = await newRequest(tokens, ids, 'Bloqueo por deuda');
    const period = await prisma.billingPeriod.findFirst({ orderBy: { startsAt: 'desc' } });
    if (!period) throw new Error('No hay períodos de facturación para colgar la liquidación de prueba.');
    // Solo la liquidación ficticia (moneda QAX) de la empresa QA, por si quedó de una corrida anterior.
    await prisma.billingSettlement.deleteMany({ where: { companyId: ids.supplier.companyId, currency: 'QAX' } });
    const settlement = await prisma.billingSettlement.create({
      data: {
        periodId: period.id, companyId: ids.supplier.companyId, payer: 'SUPPLIER', currency: 'QAX', documentNumber: `QA-${Date.now()}`,
        status: 'OVERDUE', grandTotal: 1500, dueAt: new Date(Date.now() - 31 * 86400000),
      },
    }).catch(async (error) => {
      throw new Error(`No se pudo crear la liquidación de prueba: ${error.message.split('\n').pop()}`);
    });
    const blocked = await call(tokens.seller, 'POST', `/quotes/request/${request.id}`, { currency: 'ARS', items: [{ requestItemId: request.items[0].id, unitPrice: 100, availability: 'QUOTED' }] }, { expectError: true });
    check('Con 31 días de deuda no puede cotizar', blocked.status === 403, `HTTP ${blocked.status}`);
    check('El mensaje explica cómo regularizar', String(blocked.data?.message ?? '').includes('Facturación'));
    await prisma.billingSettlement.update({ where: { id: settlement.id }, data: { status: 'PAID' } });
    const ok = await quote(tokens.seller, request, { net: 100 });
    check('Pagada la deuda, vuelve a cotizar', Boolean(ok.id));
    await prisma.billingSettlement.delete({ where: { id: settlement.id } });
  });

  await scenario('C07', 'Pedidos en proceso y resumen de inicio (ATARIA)', async () => {
    const request = await newRequest(tokens, ids, 'Pedidos en proceso');
    const q = await quote(tokens.seller, request, { net: 200 });
    await toConfirmedOrder(tokens, request, q.id);
    let home = await call(tokens.supplier, 'GET', '/assistant/home/supplier');
    let item = home.inProcess.find((o) => o.requestId === request.id);
    check('OC confirmada sin despachar figura como "Falta despachar"', item?.reason === 'dispatch', item?.label);
    await call(tokens.supplier, 'POST', `/operations/${request.id}/deliveries`, { items: [{ lineKey: request.items[0].id, quantity: 100 }], remitoNumber: 'R 0001-00000701' });
    home = await call(tokens.seller, 'GET', '/assistant/home/supplier');
    item = home.inProcess.find((o) => o.requestId === request.id);
    check('Remito enviado sin confirmar: "Falta confirmación del cliente" (también para el vendedor)', item?.reason === 'receipt', item?.label);
    const buyerHome = await call(tokens.buyer, 'GET', '/assistant/home/buyer');
    const toReceive = buyerHome.items.find((i) => i.key === 'receipts_to_confirm');
    check('El comprador ve la entrega para confirmar en su inicio', toReceive && toReceive.value >= 1, String(toReceive?.value));
  });

  // ------------------------------------------------------------- resumen
  const failed = results.filter((r) => !r.ok);
  console.log(`\n==== ${results.length - failed.length}/${results.length} casos OK ====`);
  require('fs').writeFileSync(require('path').join(__dirname, 'qa-flujos.resultado.json'), JSON.stringify({ fecha: new Date().toISOString(), api: API, results }, null, 2));
  if (failed.length) process.exitCode = 1;
}

/** Borra todo lo de las empresas QA (solo esas). */
async function clean() {
  const companies = await prisma.company.findMany({ where: { name: { in: [QA.buyer.company, QA.supplier.company, QA.supplier2.company] } }, select: { id: true } });
  const companyIds = companies.map((c) => c.id);
  if (!companyIds.length) return console.log('No hay empresas QA.');
  const requests = await prisma.request.findMany({ where: { buyerCompanyId: { in: companyIds } }, select: { id: true } });
  const requestIds = requests.map((r) => r.id);
  await prisma.billingCommission.deleteMany({ where: { requestId: { in: requestIds } } });
  await prisma.sellerCommission.deleteMany({ where: { requestId: { in: requestIds } } });
  await prisma.buyerCredit.deleteMany({ where: { requestId: { in: requestIds } } });
  await prisma.operationDocument.deleteMany({ where: { requestId: { in: requestIds } } });
  await prisma.request.updateMany({ where: { id: { in: requestIds } }, data: { awardedQuoteId: null } });
  await prisma.request.deleteMany({ where: { id: { in: requestIds } } });
  await prisma.billingSettlement.deleteMany({ where: { companyId: { in: companyIds }, documentNumber: { startsWith: 'QA-' } } });
  console.log(`Borradas ${requestIds.length} operaciones QA (las cuentas QA quedan para seguir probando).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
