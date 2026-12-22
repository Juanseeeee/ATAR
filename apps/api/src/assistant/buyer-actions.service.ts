import { Injectable } from '@nestjs/common';
import {
  OrderFulfillmentStatus,
  QuoteStatus,
  RequestStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { SupplierDataService } from '../companies/supplier-data.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeText, rankSupplierMatches } from './assistant.service';
import type { OrderLine } from './order-lines';
import type { AdvisorTurn } from './supplier-advisor.ai';

/**
 * Lo que ATARIA del comprador resuelve sobre sus pedidos ya hechos: resumen
 * del dia, calificar a un proveedor, repetir un pedido, ajustar una solicitud
 * abierta y bajar sus PDFs. Solo lee y propone: las acciones las confirma el
 * comprador con un boton (con los endpoints y permisos de siempre).
 */

export type RatingProposal = {
  supplierCompanyId: string;
  supplierName: string;
  score: number | null;
  comment: string | null;
  /** Ya lo habia calificado: se actualiza. */
  previous: { score: number; comment: string | null } | null;
};

export type RequestEditProposal = {
  requestId: string;
  title: string;
  items: {
    requestItemId: string;
    product: string;
    from: number | null;
    to: number;
    unit: string | null;
  }[];
  dueDate: { from: string | null; to: string } | null;
};

export type DocumentProposal = {
  kind: 'request' | 'quote' | 'order';
  id: string;
  title: string;
  label: string;
};

const OPEN: RequestStatus[] = [
  RequestStatus.DRAFT,
  RequestStatus.PUBLISHED,
  RequestStatus.REVIEWING,
];

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function dateLabel(value: Date | string) {
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(value));
}

/** Busca por palabras del pedido (titulo, productos y mes en que se pidio). */
function pickRequest<
  T extends {
    title: string;
    traceCode?: string | null;
    createdAt: Date;
    items: { productName: string }[];
  },
>(hint: string | null | undefined, requests: T[]): T | undefined {
  const words = hint?.trim();
  if (!words) return undefined;
  return rankSupplierMatches(
    words,
    requests.map((r) => ({
      ...r,
      name: `${r.title} ${r.items.map((i) => i.productName).join(' ')} ${MONTHS[r.createdAt.getMonth()]} ${r.traceCode ?? ''}`,
    })),
  )[0];
}

/** Las especificaciones de un renglon guardado ("Familia: X\nCampo: v; Campo: v\nnotas") de vuelta a ficha. */
export function itemToLine(item: {
  productName: string;
  category: string | null;
  quantity: number | null;
  unit: string | null;
  specifications: string | null;
}): OrderLine {
  let family = '';
  const specs: Record<string, string> = {};
  const notes: string[] = [];
  let quantity: number | null = item.quantity;
  for (const raw of (item.specifications ?? '').split('\n')) {
    const text = raw.trim();
    if (!text) continue;
    const familyMatch = /^Familia:\s*(.+)$/i.exec(text);
    if (familyMatch) {
      family = familyMatch[1].trim().slice(0, 80);
      continue;
    }
    const quantityMatch = /^Cantidad:\s*([\d.,]+)/i.exec(text);
    if (quantityMatch && quantity === null) {
      const value = Number(
        quantityMatch[1].replace(/\./g, '').replace(',', '.'),
      );
      if (Number.isFinite(value) && value > 0) quantity = value;
      continue;
    }
    const pairs = text
      .split(';')
      .map((part) => /^([^:]{1,80}):\s*(.+)$/.exec(part.trim()));
    if (pairs.length && pairs.every(Boolean)) {
      for (const pair of pairs)
        specs[pair![1].trim()] = pair![2].trim().slice(0, 300);
      continue;
    }
    notes.push(text);
  }
  return {
    product: item.productName.slice(0, 160),
    family,
    category: item.category ?? '',
    quantity,
    unit: (item.unit ?? '').slice(0, 40),
    specs,
    notes: notes.join(' ').slice(0, 1000),
  };
}

@Injectable()
export class BuyerActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supplierData: SupplierDataService,
  ) {}

  /** "¿Qué novedades tengo?": lo pendiente de sus pedidos, en una respuesta. */
  async summary(buyerCompanyId: string, userId: string) {
    const [requests, unread] = await Promise.all([
      this.prisma.request.findMany({
        where: {
          buyerCompanyId,
          status: { notIn: [RequestStatus.CANCELLED, RequestStatus.COMPLETED] },
        },
        orderBy: { updatedAt: 'desc' },
        take: 50,
        select: {
          id: true,
          title: true,
          traceCode: true,
          status: true,
          order: { select: { fulfillmentStatus: true } },
          awardedQuote: {
            select: { supplierCompany: { select: { name: true } } },
          },
          quotes: {
            where: { status: QuoteStatus.SUBMITTED },
            select: { id: true },
          },
        },
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    const toDecide = requests.filter(
      (r) =>
        (r.status === RequestStatus.PUBLISHED ||
          r.status === RequestStatus.REVIEWING) &&
        r.quotes.length > 0,
    );
    const waiting = requests.filter(
      (r) =>
        (r.status === RequestStatus.PUBLISHED ||
          r.status === RequestStatus.REVIEWING) &&
        r.quotes.length === 0,
    );
    const withoutOrder = requests.filter(
      (r) =>
        r.status === RequestStatus.AWARDED ||
        r.status === RequestStatus.NEGOTIATING,
    );
    const delivered = requests.filter(
      (r) => r.order?.fulfillmentStatus === OrderFulfillmentStatus.DELIVERED,
    );
    const onTheWay = requests.filter(
      (r) => r.order?.fulfillmentStatus === OrderFulfillmentStatus.DISPATCHED,
    );
    const inProgress = requests.filter(
      (r) =>
        r.status === RequestStatus.ORDER_ISSUED &&
        r.order &&
        r.order.fulfillmentStatus !== OrderFulfillmentStatus.DISPATCHED &&
        r.order.fulfillmentStatus !== OrderFulfillmentStatus.DELIVERED,
    );

    const parts: string[] = [];
    if (toDecide.length) {
      const quotes = toDecide.reduce((sum, r) => sum + r.quotes.length, 0);
      parts.push(
        toDecide.length === 1
          ? `te ${quotes === 1 ? 'llegó una cotización' : `llegaron ${quotes} cotizaciones`} para «${toDecide[0].title}» y falta que elijas`
          : `tenés cotizaciones para elegir en ${toDecide.length} pedidos`,
      );
    }
    if (withoutOrder.length) {
      parts.push(
        withoutOrder.length === 1
          ? `falta emitir la orden de compra de «${withoutOrder[0].title}»`
          : `faltan emitir ${withoutOrder.length} órdenes de compra`,
      );
    }
    if (delivered.length) {
      parts.push(
        delivered.length === 1
          ? `${delivered[0].awardedQuote?.supplierCompany.name ?? 'el proveedor'} marcó como entregado «${delivered[0].title}» y falta que confirmes la recepción`
          : `${delivered.length} pedidos entregados esperan que confirmes la recepción`,
      );
    }
    if (onTheWay.length) {
      parts.push(
        onTheWay.length === 1
          ? `«${onTheWay[0].title}» ya está en camino`
          : `${onTheWay.length} pedidos están en camino`,
      );
    }
    if (inProgress.length) {
      parts.push(
        `${plural(inProgress.length, 'pedido sigue', 'pedidos siguen')} en preparación`,
      );
    }
    if (waiting.length) {
      parts.push(
        `${plural(waiting.length, 'solicitud espera', 'solicitudes esperan')} cotizaciones`,
      );
    }
    if (unread) {
      parts.push(
        `tenés ${plural(unread, 'aviso sin leer', 'avisos sin leer')}`,
      );
    }
    const list =
      parts.length > 1
        ? `${parts.slice(0, -1).join('; ')} y ${parts[parts.length - 1]}`
        : parts[0];
    const first = list ? list.charAt(0).toUpperCase() + list.slice(1) : '';
    const next = toDecide.length
      ? ' ¿Querés ver las cotizaciones?'
      : delivered.length
        ? ' ¿Confirmamos la recepción?'
        : withoutOrder.length
          ? ' ¿Emitimos la orden de compra?'
          : '';
    return {
      reply: parts.length
        ? `${first}.${next}`
        : 'Está todo al día: no tenés cotizaciones para elegir ni pedidos pendientes. Contame qué necesitás y te lo armo.',
      /** El pedido con cotizaciones para elegir (se muestra la tarjeta). */
      requestHint: toDecide[0]?.title ?? null,
    };
  }

  /** "Repetí el pedido de bolsas": los renglones de un pedido anterior, como ficha nueva. */
  async previousOrder(result: AdvisorTurn, buyerCompanyId: string) {
    const requests = await this.prisma.request.findMany({
      where: { buyerCompanyId, status: { not: RequestStatus.DRAFT } },
      orderBy: { createdAt: 'desc' },
      take: 40,
      select: {
        id: true,
        title: true,
        traceCode: true,
        createdAt: true,
        items: {
          orderBy: { position: 'asc' },
          select: {
            productName: true,
            category: true,
            quantity: true,
            unit: true,
            specifications: true,
          },
        },
        awardedQuote: {
          select: { supplierCompany: { select: { name: true } } },
        },
      },
    });
    const request =
      pickRequest(result.request_hint, requests) ?? requests[0] ?? null;
    if (!request || request.items.length === 0) return null;
    return {
      title: request.title,
      createdAt: request.createdAt,
      supplierName: request.awardedQuote?.supplierCompany.name ?? null,
      lines: request.items.map(itemToLine),
    };
  }

  /** "Calificá a Rafias del Sur con 5": a quién, con qué puntaje y si ya lo había calificado. */
  async rating(
    result: AdvisorTurn,
    user: AuthUser,
    buyerCompanyId: string,
    activeCompanyId?: string,
  ): Promise<{ rating?: RatingProposal; reply: string }> {
    const quotes = await this.prisma.quote.findMany({
      where: {
        request: { buyerCompanyId },
        status: {
          in: [
            QuoteStatus.AWARDED,
            QuoteStatus.SUBMITTED,
            QuoteStatus.REJECTED,
          ],
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 60,
      select: {
        status: true,
        supplierCompany: { select: { id: true, name: true } },
        request: {
          select: {
            title: true,
            traceCode: true,
            createdAt: true,
            items: { select: { productName: true } },
          },
        },
      },
    });
    // Un candidato por empresa: primero a las que les compró.
    const bySupplier = new Map<
      string,
      { id: string; name: string; bought: boolean; titles: string }
    >();
    for (const quote of quotes) {
      const current = bySupplier.get(quote.supplierCompany.id);
      const titles = `${quote.request.title} ${quote.request.items.map((i) => i.productName).join(' ')}`;
      bySupplier.set(quote.supplierCompany.id, {
        id: quote.supplierCompany.id,
        name: quote.supplierCompany.name,
        bought:
          (current?.bought ?? false) || quote.status === QuoteStatus.AWARDED,
        titles: `${current?.titles ?? ''} ${titles}`,
      });
    }
    const candidates = [...bySupplier.values()].sort(
      (a, b) => Number(b.bought) - Number(a.bought),
    );
    const named = result.supplier_name?.trim()
      ? rankSupplierMatches(result.supplier_name, candidates)[0]
      : undefined;
    const byOrder = result.request_hint?.trim()
      ? candidates.find((c) =>
          normalizeText(c.titles).includes(normalizeText(result.request_hint!)),
        )
      : undefined;
    const target = named ?? byOrder ?? candidates.find((c) => c.bought);
    if (!target) {
      return {
        reply: result.supplier_name
          ? `No encontré a "${result.supplier_name}" entre los proveedores con los que trabajaste. Podés calificarlo desde su perfil si hablaste con ellos.`
          : '¿A qué proveedor querés calificar? Decime la empresa.',
      };
    }
    const status = await this.supplierData.ratingForBuyer(
      user,
      target.id,
      activeCompanyId,
    );
    if (!status.canRate) {
      return {
        reply: `Para calificar a ${target.name} primero tenés que haber hablado con ellos por el chat o haberles comprado.`,
      };
    }
    const score =
      result.rating_score &&
      result.rating_score >= 1 &&
      result.rating_score <= 5
        ? result.rating_score
        : null;
    const rating: RatingProposal = {
      supplierCompanyId: target.id,
      supplierName: target.name,
      score,
      comment: result.rating_comment?.trim().slice(0, 1000) || null,
      previous: status.mine
        ? { score: status.mine.score, comment: status.mine.comment }
        : null,
    };
    const again = rating.previous
      ? ` Ya lo habías calificado con ${rating.previous.score}: se actualiza.`
      : '';
    return {
      rating,
      reply: score
        ? `Te dejo lista la calificación de ${target.name} con ${score} ${score === 1 ? 'estrella' : 'estrellas'}.${again} Tocá Calificar para publicarla.`
        : `¿Cuántas estrellas le ponés a ${target.name}, del 1 al 5? Elegilas acá o decímelo.${again}`,
    };
  }

  /** "Cambiá la cantidad a 40.000" / "corré la entrega al 20": el cambio, listo para confirmar. */
  async requestEdit(
    result: AdvisorTurn,
    buyerCompanyId: string,
  ): Promise<{ requestEdit?: RequestEditProposal; reply: string }> {
    const requests = await this.prisma.request.findMany({
      where: { buyerCompanyId, status: { in: OPEN } },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        title: true,
        traceCode: true,
        createdAt: true,
        dueDate: true,
        items: {
          orderBy: { position: 'asc' },
          select: { id: true, productName: true, quantity: true, unit: true },
        },
        _count: {
          select: { quotes: { where: { status: { not: QuoteStatus.DRAFT } } } },
        },
      },
    });
    const request = pickRequest(result.request_hint, requests) ?? requests[0];
    if (!request) {
      return {
        reply:
          'No tenés solicitudes abiertas para modificar. Una vez adjudicada, los cambios se acuerdan con el proveedor por el chat.',
      };
    }
    const label = `«${request.title}»`;
    const quantity =
      result.edit_quantity && result.edit_quantity > 0
        ? Math.round(result.edit_quantity)
        : null;
    const due =
      result.edit_due_date && /^\d{4}-\d{2}-\d{2}$/.test(result.edit_due_date)
        ? result.edit_due_date
        : null;
    if (!quantity && !due) {
      return {
        reply: `¿Qué le cambio a ${label}? Puedo cambiar la cantidad de un producto o la fecha de entrega.`,
      };
    }
    const items: RequestEditProposal['items'] = [];
    if (quantity) {
      if (request._count.quotes > 0) {
        return {
          reply: `${label} ya recibió cotizaciones: si cambio la cantidad quedarían desactualizadas. Podés cancelarla y pedirla de nuevo, o avisarle al proveedor por el chat.${due ? ' La fecha de entrega sí la puedo cambiar: decime solo la fecha.' : ''}`,
        };
      }
      const hint = result.edit_item_hint?.trim();
      const item =
        (hint &&
          rankSupplierMatches(
            hint,
            request.items.map((i) => ({ ...i, name: i.productName })),
          )[0]) ||
        (request.items.length === 1 ? request.items[0] : undefined);
      if (!item) {
        return {
          reply: `${label} tiene ${request.items.length} productos. ¿A cuál le cambio la cantidad? (${request.items.map((i) => i.productName).join(', ')})`,
        };
      }
      items.push({
        requestItemId: item.id,
        product: item.productName,
        from: item.quantity,
        to: quantity,
        unit: item.unit,
      });
    }
    const requestEdit: RequestEditProposal = {
      requestId: request.id,
      title: request.title,
      items,
      dueDate: due
        ? { from: request.dueDate?.toISOString() ?? null, to: due }
        : null,
    };
    const changes = [
      ...items.map(
        (i) =>
          `${i.product}: ${i.to.toLocaleString('es-AR')}${i.unit ? ` ${i.unit}` : ''}`,
      ),
      due ? `entrega para el ${dateLabel(due)}` : '',
    ].filter(Boolean);
    const notice =
      due && request._count.quotes > 0
        ? ' A los proveedores que ya cotizaron les aviso de la fecha nueva.'
        : '';
    return {
      requestEdit,
      reply: `Te dejo listo el cambio en ${label}: ${changes.join(' y ')}.${notice} Tocá Guardar cambios para confirmar.`,
    };
  }

  /** "Mandame la orden de compra en PDF": qué documento y de qué pedido. */
  async document(
    result: AdvisorTurn,
    buyerCompanyId: string,
  ): Promise<{ document?: DocumentProposal; reply: string }> {
    const kind =
      result.doc_kind ?? (result.supplier_name ? 'quote' : 'request');
    const requests = await this.prisma.request.findMany({
      where: {
        buyerCompanyId,
        status: { not: RequestStatus.CANCELLED },
        ...(kind === 'order' ? { order: { isNot: null } } : {}),
        ...(kind === 'quote'
          ? {
              quotes: {
                some: {
                  status: {
                    in: [
                      QuoteStatus.SUBMITTED,
                      QuoteStatus.AWARDED,
                      QuoteStatus.REJECTED,
                    ],
                  },
                },
              },
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        title: true,
        traceCode: true,
        createdAt: true,
        awardedQuoteId: true,
        items: { select: { productName: true } },
        order: { select: { orderNumber: true } },
        quotes: {
          where: {
            status: {
              in: [
                QuoteStatus.SUBMITTED,
                QuoteStatus.AWARDED,
                QuoteStatus.REJECTED,
              ],
            },
          },
          select: { id: true, supplierCompany: { select: { name: true } } },
        },
      },
    });
    let request = pickRequest(result.request_hint, requests);
    let quoteId: string | null = null;
    let supplierName: string | null = null;
    if (kind === 'quote' && result.supplier_name?.trim()) {
      // La empresa manda: busca su cotización en los pedidos (empezando por el nombrado).
      const pool = request ? [request, ...requests] : requests;
      for (const candidate of pool) {
        const match = rankSupplierMatches(
          result.supplier_name,
          candidate.quotes.map((q) => ({ ...q, name: q.supplierCompany.name })),
        )[0];
        if (match) {
          request = candidate;
          quoteId = match.id;
          supplierName = match.supplierCompany.name;
          break;
        }
      }
    }
    request = request ?? requests[0];
    const what = {
      request: 'la solicitud',
      quote: 'la cotización',
      order: 'la orden de compra',
    }[kind];
    if (!request) {
      return {
        reply:
          kind === 'order'
            ? 'Todavía no emitiste ninguna orden de compra.'
            : kind === 'quote'
              ? 'Todavía no te llegó ninguna cotización.'
              : 'Todavía no mandaste ninguna solicitud.',
      };
    }
    if (kind === 'quote' && !quoteId) {
      const quote =
        request.quotes.find((q) => q.id === request.awardedQuoteId) ??
        (request.quotes.length === 1 ? request.quotes[0] : undefined);
      if (!quote) {
        return {
          reply: `«${request.title}» tiene ${request.quotes.length} cotizaciones. ¿De qué proveedor querés el PDF? (${request.quotes.map((q) => q.supplierCompany.name).join(', ')})`,
        };
      }
      quoteId = quote.id;
      supplierName = quote.supplierCompany.name;
    }
    const document: DocumentProposal = {
      kind,
      id: kind === 'quote' ? quoteId! : request.id,
      title: request.title,
      label:
        kind === 'order'
          ? `Orden de compra${request.order?.orderNumber ? ` ${request.order.orderNumber}` : ''}`
          : kind === 'quote'
            ? `Cotización de ${supplierName}`
            : 'Solicitud de pedido',
    };
    return {
      document,
      reply: `Te dejo ${what} de «${request.title}»${supplierName ? ` de ${supplierName}` : ''} para abrir o descargar en PDF.`,
    };
  }
}
