import { Injectable } from '@nestjs/common';
import {
  DeliveryStatus,
  InvoiceKind,
  MembershipRole,
  OrderFulfillmentStatus,
  Prisma,
  QuoteStatus,
  RequestStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import {
  resolveBuyerWorkspace,
  resolveSupplierWorkspace,
} from '../common/workspace.util';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Lo que ATARIA muestra al abrir: los pendientes de cada perfil, como botones
 * que le preguntan a ATARIA por el detalle. Los mismos datos (con la lista de
 * pedidos de cada caso) son los que usa para responder esas preguntas.
 */

export type BriefingTone = 'alert' | 'info' | 'good';

export type BriefingItem = {
  key: string;
  value: number;
  /** "órdenes de compra sin confirmar" (en plural; el front arma el singular). */
  label: string;
  singular: string;
  /** Etiqueta corta para el celular. */
  short: string;
  /** Lo que se le pregunta a ATARIA al tocarlo. */
  ask: string;
  tone: BriefingTone;
  /** Dato extra en una línea ("$ 1.200.000 en total"). */
  detail?: string;
};

/** Un pedido del botón "Pedidos en proceso": por qué necesita atención. */
export type InProcessOrder = {
  requestId: string;
  traceCode: string | null;
  title: string;
  /** Cliente (para el proveedor). */
  counterpart: string;
  /** dispatch: orden confirmada sin despachar; receipt: remito enviado sin confirmación del cliente. */
  reason: 'dispatch' | 'receipt';
  label: string;
  /** Días desde la última novedad (confirmación o despacho). */
  days: number;
  deliveryCode: string | null;
  href: string;
};

export type HomeBriefing = {
  profile: 'buyer' | 'seller' | 'company';
  items: BriefingItem[];
  /** Pedidos en proceso que necesitan atención (proveedor y vendedor). */
  inProcess?: InProcessOrder[];
};

const DAY = 24 * 60 * 60 * 1000;
/** Pedido confirmado o en producción sin novedades hace más de esto. */
const STALLED_DAYS = 5;
/** Entrega en camino sin que el cliente confirme hace más de esto. */
const RECEIPT_DAYS = 3;
/** Actividad de vendedores: la última semana. */
const ACTIVITY_DAYS = 7;
const MAX_LISTED = 15;

const FULFILLMENT_LABEL: Record<OrderFulfillmentStatus, string> = {
  ISSUED: 'Orden emitida, sin confirmar por el proveedor',
  CONFIRMED: 'Confirmada por el proveedor',
  IN_PRODUCTION: 'En producción',
  DISPATCHED: 'Despachada',
  DELIVERED: 'Entregada (falta la confirmación del comprador)',
};

const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  IN_TRANSIT: 'En camino',
  RECEIVED: 'Recibida conforme',
  RECEIVED_WITH_DIFFERENCES: 'Recibida con diferencias',
  REJECTED: 'Rechazada',
};

const orderInclude = {
  buyerCompany: { select: { name: true } },
  awardedQuote: {
    select: {
      amount: true,
      currency: true,
      sellerUserId: true,
      supplierCompany: { select: { name: true } },
    },
  },
  order: {
    select: {
      orderNumber: true,
      fulfillmentStatus: true,
      issuedAt: true,
      promisedDate: true,
      updatedAt: true,
      deliveries: {
        orderBy: { sequence: 'asc' },
        select: {
          sequence: true,
          status: true,
          dispatchedAt: true,
          receivedAt: true,
        },
      },
      invoices: { select: { kind: true } },
    },
  },
} satisfies Prisma.RequestInclude;

type OrderRow = Prisma.RequestGetPayload<{ include: typeof orderInclude }>;

const isoDay = (value: Date | null | undefined) =>
  value ? value.toISOString().slice(0, 10) : null;

const money = (amount: number, currency: string) =>
  `${currency === 'USD' ? 'US$' : '$'} ${Math.round(amount).toLocaleString('es-AR')}`;

@Injectable()
export class HomeBriefingService {
  constructor(private readonly prisma: PrismaService) {}

  // ------------------------------------------------------------ proveedor

  async supplier(user: AuthUser, activeCompanyId?: string) {
    return (await this.supplierData(user, activeCompanyId)).briefing;
  }

  /** Detalle para que ATARIA responda "¿qué órdenes tengo sin confirmar?" y similares. */
  async supplierFacts(user: AuthUser, activeCompanyId?: string) {
    return (await this.supplierData(user, activeCompanyId)).facts;
  }

  private async supplierData(user: AuthUser, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const companyId = workspace.companyId;
    const manager = workspace.isManager;
    // El vendedor ve lo suyo: lo que cotizó o le asignaron.
    const mine: Prisma.RequestWhereInput = manager
      ? {}
      : {
          OR: [
            { awardedQuote: { sellerUserId: user.userId } },
            {
              assignments: {
                some: {
                  supplierCompanyId: companyId,
                  sellerUserId: user.userId,
                },
              },
            },
          ],
        };
    const now = Date.now();
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [open, wonThisMonth] = await Promise.all([
      this.prisma.request.findMany({
        where: {
          ...mine,
          status: RequestStatus.ORDER_ISSUED,
          awardedQuote: { supplierCompanyId: companyId },
        },
        include: orderInclude,
        orderBy: { updatedAt: 'desc' },
        take: 300,
      }),
      this.prisma.request.findMany({
        where: {
          ...mine,
          awardedQuote: { supplierCompanyId: companyId },
          order: { issuedAt: { gte: monthStart } },
        },
        include: orderInclude,
        orderBy: { updatedAt: 'desc' },
        take: 300,
      }),
    ]);

    const unconfirmed = open.filter(
      (r) => r.order?.fulfillmentStatus === OrderFulfillmentStatus.ISSUED,
    );
    const stalled = open.filter(
      (r) =>
        r.order &&
        (r.order.fulfillmentStatus === OrderFulfillmentStatus.CONFIRMED ||
          r.order.fulfillmentStatus === OrderFulfillmentStatus.IN_PRODUCTION) &&
        now - this.lastMove(r).getTime() > STALLED_DAYS * DAY,
    );
    const overdue = open.filter(
      (r) => r.order?.promisedDate && r.order.promisedDate.getTime() < now,
    );
    const awaitingReceipt = open.filter((r) =>
      r.order?.deliveries.some(
        (d) =>
          d.status === DeliveryStatus.IN_TRANSIT &&
          now - d.dispatchedAt.getTime() > RECEIPT_DAYS * DAY,
      ),
    );
    const toInvoice = [...open, ...wonThisMonth].filter(
      (r, index, list) =>
        list.findIndex((other) => other.id === r.id) === index &&
        r.order?.deliveries.some((d) => d.receivedAt) &&
        !r.order.invoices.some((i) => i.kind === InvoiceKind.INVOICE),
    );

    const wonTotals = new Map<string, number>();
    for (const r of wonThisMonth) {
      const quote = r.awardedQuote;
      if (quote?.amount)
        wonTotals.set(
          quote.currency,
          (wonTotals.get(quote.currency) ?? 0) + quote.amount,
        );
    }
    const wonDetail = [...wonTotals]
      .map(([currency, amount]) => money(amount, currency))
      .join(' y ');

    const items: BriefingItem[] = [
      {
        key: 'orders_unconfirmed',
        value: unconfirmed.length,
        label: 'órdenes de compra sin confirmar',
        singular: 'orden de compra sin confirmar',
        short: 'OC sin confirmar',
        ask: '¿Qué órdenes de compra tengo sin confirmar?',
        tone: 'alert',
      },
      {
        key: 'production_stalled',
        value: stalled.length,
        label: 'pedidos en producción sin avance',
        singular: 'pedido en producción sin avance',
        short: 'Sin avance',
        ask: '¿Qué pedidos en producción no avanzaron?',
        tone: 'alert',
      },
      {
        key: 'overdue',
        value: overdue.length,
        label: 'pedidos atrasados',
        singular: 'pedido atrasado',
        short: 'Atrasados',
        ask: '¿Qué pedidos están atrasados?',
        tone: 'alert',
      },
      {
        key: 'receipt_pending',
        value: awaitingReceipt.length,
        label: 'entregas sin confirmar por el cliente',
        singular: 'entrega sin confirmar por el cliente',
        short: 'Entregas',
        ask: '¿Qué entregas no confirmó el cliente?',
        tone: 'info',
      },
      {
        key: 'to_invoice',
        value: toInvoice.length,
        label: 'pedidos entregados sin factura',
        singular: 'pedido entregado sin factura',
        short: 'Sin factura',
        ask: '¿Qué pedidos entregados me falta facturar?',
        tone: 'info',
      },
      {
        key: 'won_month',
        value: wonThisMonth.length,
        label: 'cotizaciones ganadas este mes',
        singular: 'cotización ganada este mes',
        short: 'Ganadas',
        ask: manager
          ? '¿Qué cotizaciones ganamos este mes?'
          : '¿Qué cotizaciones gané este mes?',
        tone: 'good',
        detail: wonDetail || undefined,
      },
    ];

    let sellersFacts: unknown = undefined;
    if (manager) {
      const activity = await this.sellerActivity(companyId, monthStart);
      sellersFacts = activity.facts;
      items.push({
        key: 'sellers_activity',
        value: activity.active,
        label: 'vendedores activos esta semana',
        singular: 'vendedor activo esta semana',
        short: 'Vendedores',
        ask: '¿Cómo vienen mis vendedores?',
        tone: activity.idle > 0 ? 'info' : 'good',
        detail:
          activity.total === 0
            ? 'Todavía no tenés vendedores'
            : activity.idle > 0
              ? `${activity.idle} sin actividad`
              : 'todos con actividad',
      });
    }

    const row = (r: OrderRow) => this.orderFact(r, 'supplier');
    const inProcess = this.inProcess(open, now);
    return {
      briefing: {
        profile: manager ? 'company' : 'seller',
        items,
        inProcess,
      } satisfies HomeBriefing,
      facts: {
        alcance: manager
          ? 'Toda la empresa'
          : 'Solo los pedidos de este vendedor',
        hoy: isoDay(new Date()),
        criterios: {
          sinAvance: `Confirmados o en producción sin novedades hace más de ${STALLED_DAYS} días`,
          entregasSinConfirmar: `Entregas en camino hace más de ${RECEIPT_DAYS} días sin que el cliente confirme la recepción`,
          atrasados: 'Fecha de entrega prometida ya vencida',
        },
        pedidosEnProceso: inProcess.map((item) => ({
          codigo: item.traceCode,
          pedido: item.title,
          cliente: item.counterpart,
          motivo: item.label,
          dias: item.days,
        })),
        ordenesSinConfirmar: unconfirmed.slice(0, MAX_LISTED).map(row),
        produccionSinAvance: stalled.slice(0, MAX_LISTED).map(row),
        atrasados: overdue.slice(0, MAX_LISTED).map(row),
        entregasSinConfirmarPorElCliente: awaitingReceipt
          .slice(0, MAX_LISTED)
          .map(row),
        entregadosSinFactura: toInvoice.slice(0, MAX_LISTED).map(row),
        ganadasEsteMes: {
          cantidad: wonThisMonth.length,
          totales: Object.fromEntries(wonTotals),
          pedidos: wonThisMonth.slice(0, MAX_LISTED).map(row),
        },
        pedidosEnCurso: open.slice(0, 30).map(row),
        ...(sellersFacts ? { vendedores: sellersFacts } : {}),
      },
    };
  }

  /** Vendedores de la empresa: cotizaciones de la semana, ganadas del mes y última actividad. */
  private async sellerActivity(companyId: string, monthStart: Date) {
    const since = new Date(Date.now() - ACTIVITY_DAYS * DAY);
    const memberships = await this.prisma.membership.findMany({
      where: { companyId, role: MembershipRole.SELLER },
      select: {
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    const sellers = memberships.map((m) => m.user);
    if (sellers.length === 0)
      return { total: 0, active: 0, idle: 0, facts: [] };
    const ids = sellers.map((s) => s.id);
    const [quotes, won] = await Promise.all([
      this.prisma.quote.findMany({
        where: {
          supplierCompanyId: companyId,
          sellerUserId: { in: ids },
          status: { not: QuoteStatus.DRAFT },
        },
        select: { sellerUserId: true, createdAt: true, updatedAt: true },
      }),
      this.prisma.request.findMany({
        where: {
          awardedQuote: {
            supplierCompanyId: companyId,
            sellerUserId: { in: ids },
          },
          order: { issuedAt: { gte: monthStart } },
        },
        select: {
          awardedQuote: {
            select: { sellerUserId: true, amount: true, currency: true },
          },
        },
      }),
    ]);
    const facts = sellers.map((seller) => {
      const own = quotes.filter((q) => q.sellerUserId === seller.id);
      const last = own.reduce<Date | null>(
        (max, q) => (!max || q.updatedAt > max ? q.updatedAt : max),
        null,
      );
      const wins = won.filter(
        (r) => r.awardedQuote?.sellerUserId === seller.id,
      );
      const totals: Record<string, number> = {};
      for (const r of wins) {
        const q = r.awardedQuote;
        if (q?.amount)
          totals[q.currency] = (totals[q.currency] ?? 0) + q.amount;
      }
      return {
        vendedor: `${seller.firstName} ${seller.lastName}`.trim(),
        cotizacionesUltimos7Dias: own.filter((q) => q.createdAt >= since)
          .length,
        ganadasEsteMes: wins.length,
        vendidoEsteMes: totals,
        ultimaActividad: isoDay(last),
        activoEstaSemana: !!last && last >= since,
      };
    });
    const active = facts.filter((f) => f.activoEstaSemana).length;
    return {
      total: sellers.length,
      active,
      idle: sellers.length - active,
      facts,
    };
  }

  // ------------------------------------------------------------ comprador

  async buyer(user: AuthUser, activeCompanyId?: string) {
    return (await this.buyerData(user, activeCompanyId)).briefing;
  }

  /** Detalle para "¿cómo vienen mis pedidos?", "¿qué entregas tengo que confirmar?". */
  async buyerFacts(user: AuthUser, activeCompanyId?: string) {
    return (await this.buyerData(user, activeCompanyId)).facts;
  }

  private async buyerData(user: AuthUser, activeCompanyId?: string) {
    const { companyId } = resolveBuyerWorkspace(user, activeCompanyId);
    const now = Date.now();
    const [requests, orders] = await Promise.all([
      this.prisma.request.findMany({
        where: {
          buyerCompanyId: companyId,
          status: {
            in: [
              RequestStatus.PUBLISHED,
              RequestStatus.REVIEWING,
              RequestStatus.AWARDED,
              RequestStatus.NEGOTIATING,
            ],
          },
        },
        orderBy: { updatedAt: 'desc' },
        take: 200,
        select: {
          title: true,
          traceCode: true,
          status: true,
          createdAt: true,
          awardedQuote: {
            select: { supplierCompany: { select: { name: true } } },
          },
          quotes: {
            where: { status: QuoteStatus.SUBMITTED },
            select: { supplierCompany: { select: { name: true } } },
          },
        },
      }),
      this.prisma.request.findMany({
        where: {
          buyerCompanyId: companyId,
          status: RequestStatus.ORDER_ISSUED,
        },
        include: orderInclude,
        orderBy: { updatedAt: 'desc' },
        take: 300,
      }),
    ]);

    const open = (r: (typeof requests)[number]) =>
      r.status === RequestStatus.PUBLISHED ||
      r.status === RequestStatus.REVIEWING;
    const toChoose = requests.filter((r) => open(r) && r.quotes.length > 0);
    const waiting = requests.filter((r) => open(r) && r.quotes.length === 0);
    const toIssue = requests.filter(
      (r) =>
        r.status === RequestStatus.AWARDED ||
        r.status === RequestStatus.NEGOTIATING,
    );
    const unconfirmed = orders.filter(
      (r) => r.order?.fulfillmentStatus === OrderFulfillmentStatus.ISSUED,
    );
    const preparing = orders.filter(
      (r) =>
        r.order?.fulfillmentStatus === OrderFulfillmentStatus.CONFIRMED ||
        r.order?.fulfillmentStatus === OrderFulfillmentStatus.IN_PRODUCTION,
    );
    const toReceive = orders.filter(
      (r) =>
        r.order?.deliveries.some(
          (d) => d.status === DeliveryStatus.IN_TRANSIT,
        ) || r.order?.fulfillmentStatus === OrderFulfillmentStatus.DELIVERED,
    );
    const overdue = orders.filter(
      (r) => r.order?.promisedDate && r.order.promisedDate.getTime() < now,
    );

    const items: BriefingItem[] = [
      {
        key: 'quotes_to_choose',
        value: toChoose.length,
        label: 'pedidos con cotizaciones para elegir',
        singular: 'pedido con cotizaciones para elegir',
        short: 'Cotizaciones',
        ask: '¿Qué cotizaciones me llegaron?',
        tone: 'alert',
        detail: toChoose.length
          ? `${toChoose.reduce((sum, r) => sum + r.quotes.length, 0)} cotizaciones en total`
          : undefined,
      },
      {
        key: 'receipts_to_confirm',
        value: toReceive.length,
        label: 'entregas para confirmar',
        singular: 'entrega para confirmar',
        short: 'Recibir',
        ask: '¿Qué entregas tengo que confirmar?',
        tone: 'alert',
      },
      {
        key: 'orders_to_issue',
        value: toIssue.length,
        label: 'órdenes de compra por emitir',
        singular: 'orden de compra por emitir',
        short: 'OC a emitir',
        ask: '¿Qué órdenes de compra me falta emitir?',
        tone: 'alert',
      },
      {
        key: 'overdue',
        value: overdue.length,
        label: 'pedidos atrasados',
        singular: 'pedido atrasado',
        short: 'Atrasados',
        ask: '¿Qué pedidos están atrasados?',
        tone: 'alert',
      },
      {
        key: 'orders_unconfirmed',
        value: unconfirmed.length,
        label: 'órdenes sin confirmar por el proveedor',
        singular: 'orden sin confirmar por el proveedor',
        short: 'Sin confirmar',
        ask: '¿Qué órdenes de compra no me confirmaron?',
        tone: 'info',
      },
      {
        key: 'orders_in_progress',
        value: preparing.length,
        label: 'pedidos en preparación',
        singular: 'pedido en preparación',
        short: 'En curso',
        ask: '¿Cómo vienen mis pedidos?',
        tone: 'info',
      },
      {
        key: 'waiting_quotes',
        value: waiting.length,
        label: 'solicitudes esperando cotización',
        singular: 'solicitud esperando cotización',
        short: 'Esperando',
        ask: '¿Qué solicitudes siguen sin cotización?',
        tone: 'info',
      },
    ];

    const request = (r: (typeof requests)[number]) => ({
      codigo: r.traceCode,
      pedido: r.title,
      creado: isoDay(r.createdAt),
      cotizaciones: r.quotes.map((q) => q.supplierCompany.name),
      proveedorElegido: r.awardedQuote?.supplierCompany.name ?? null,
    });
    const row = (r: OrderRow) => this.orderFact(r, 'buyer');
    return {
      briefing: { profile: 'buyer', items } satisfies HomeBriefing,
      facts: {
        hoy: isoDay(new Date()),
        conCotizacionesParaElegir: toChoose.slice(0, MAX_LISTED).map(request),
        esperandoCotizacion: waiting.slice(0, MAX_LISTED).map(request),
        ordenesPorEmitir: toIssue.slice(0, MAX_LISTED).map(request),
        entregasParaConfirmar: toReceive.slice(0, MAX_LISTED).map(row),
        atrasados: overdue.slice(0, MAX_LISTED).map(row),
        sinConfirmarPorElProveedor: unconfirmed.slice(0, MAX_LISTED).map(row),
        enPreparacion: preparing.slice(0, MAX_LISTED).map(row),
        pedidosEnCurso: orders.slice(0, 30).map(row),
        comoConfirmar:
          'Para confirmar una entrega, el comprador puede decir "ya llegó lo de <pedido>" o tocar Confirmar recepción en el pedido.',
      },
    };
  }

  // ------------------------------------------------------------ comunes

  /** Última novedad del pedido: la orden o su último despacho. */
  /**
   * "Pedidos en proceso": orden confirmada que no avanzó a la entrega (hay
   * que despachar) y remitos enviados que el cliente todavía no confirmó.
   * Los más viejos primero.
   */
  private inProcess(open: OrderRow[], now: number): InProcessOrder[] {
    const list: InProcessOrder[] = [];
    const days = (from: Date) =>
      Math.max(0, Math.floor((now - from.getTime()) / DAY));
    for (const r of open) {
      const order = r.order;
      if (!order) continue;
      const base = {
        requestId: r.id,
        traceCode: r.traceCode,
        title: r.title,
        counterpart: r.buyerCompany.name,
        href: `/dashboard/proveedor/pedidos/${r.id}#entregas`,
      };
      const inTransit = order.deliveries.filter(
        (d) => d.status === DeliveryStatus.IN_TRANSIT,
      );
      for (const d of inTransit) {
        const code = `E${String(d.sequence).padStart(2, '0')}`;
        list.push({
          ...base,
          reason: 'receipt',
          label: `Remito ${code} enviado: falta que el cliente confirme la recepción`,
          days: days(d.dispatchedAt),
          deliveryCode: code,
        });
      }
      const preparing =
        order.fulfillmentStatus === OrderFulfillmentStatus.CONFIRMED ||
        order.fulfillmentStatus === OrderFulfillmentStatus.IN_PRODUCTION;
      if (preparing && inTransit.length === 0) {
        const partial = order.deliveries.some((d) => d.receivedAt);
        list.push({
          ...base,
          reason: 'dispatch',
          label: partial
            ? 'Entrega parcial recibida: falta despachar el saldo'
            : order.fulfillmentStatus === OrderFulfillmentStatus.CONFIRMED
              ? 'Orden confirmada: falta avanzar con la entrega'
              : 'En producción: falta informar el despacho',
          days: days(this.lastMove(r)),
          deliveryCode: null,
        });
      }
    }
    return list.sort((a, b) => b.days - a.days);
  }

  private lastMove(r: OrderRow) {
    const order = r.order!;
    return order.deliveries.reduce(
      (max, d) => (d.dispatchedAt > max ? d.dispatchedAt : max),
      order.updatedAt,
    );
  }

  private orderFact(r: OrderRow, side: 'buyer' | 'supplier') {
    const order = r.order;
    const quote = r.awardedQuote;
    return {
      codigo: r.traceCode,
      ordenDeCompra: order?.orderNumber ?? null,
      pedido: r.title,
      ...(side === 'supplier'
        ? { cliente: r.buyerCompany.name }
        : { proveedor: quote?.supplierCompany.name ?? null }),
      importe: quote?.amount ? money(quote.amount, quote.currency) : null,
      estado: order ? FULFILLMENT_LABEL[order.fulfillmentStatus] : null,
      emitida: isoDay(order?.issuedAt),
      ultimaNovedad: order ? isoDay(this.lastMove(r)) : null,
      fechaPrometida: isoDay(order?.promisedDate),
      entregas: (order?.deliveries ?? []).map((d) => ({
        numero: `E${String(d.sequence).padStart(2, '0')}`,
        estado: DELIVERY_LABEL[d.status],
        despachada: isoDay(d.dispatchedAt),
        recibida: isoDay(d.receivedAt),
      })),
      facturada:
        order?.invoices.some((i) => i.kind === InvoiceKind.INVOICE) ?? false,
    };
  }
}
