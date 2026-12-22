/**
 * Los datos de una solicitud y sus cotizaciones, ordenados y con nombres en
 * castellano, para que ATARIA responda preguntas puntuales. Al comprador
 * nunca le llega el precio neto del proveedor ni las comisiones.
 */

const REQUEST_STATUS: Record<string, string> = {
  DRAFT: 'borrador',
  PUBLISHED: 'abierta, recibiendo cotizaciones',
  REVIEWING: 'en evaluación de cotizaciones',
  AWARDED: 'adjudicada, falta la orden de compra',
  NEGOTIATING: 'en negociación',
  ORDER_ISSUED: 'con orden de compra emitida',
  COMPLETED: 'completada',
  CANCELLED: 'cancelada',
};

const QUOTE_STATUS: Record<string, string> = {
  DRAFT: 'borrador sin enviar',
  SUBMITTED: 'enviada, esperando respuesta del comprador',
  AWARDED: 'aceptada (ganó la compra)',
  REJECTED: 'no seleccionada',
  WITHDRAWN: 'retirada',
};

const FULFILLMENT: Record<string, string> = {
  ISSUED: 'emitida, esperando que el proveedor la confirme',
  CONFIRMED: 'confirmada por el proveedor',
  IN_PRODUCTION: 'en producción',
  DISPATCHED: 'despachada',
  DELIVERED: 'entregada',
};

const AVAILABILITY: Record<string, string> = {
  QUOTED: 'cotizado',
  UNAVAILABLE: 'no lo tiene',
  ALTERNATIVE: 'ofrece una alternativa',
};

type Item = {
  id: string;
  productName: string;
  quantity: number | null;
  unit: string | null;
  specifications: string | null;
};

type QuoteLine = {
  requestItemId: string;
  availability: string;
  unitPrice: number | null;
  netUnitPrice?: number | null;
  note: string | null;
};

export type FactsQuote = {
  status: string;
  amount: number | null;
  netAmount?: number | null;
  currency: string;
  leadTimeDays: number | null;
  paymentTerms: string | null;
  validUntil: Date | null;
  minimumOrder: number | null;
  technicalComment: string | null;
  createdAt: Date;
  updatedAt: Date;
  supplierCompany: { name: string };
  items: QuoteLine[];
};

export type FactsRequest = {
  traceCode?: string | null;
  title: string;
  productName: string | null;
  description: string;
  status: string;
  quantityRequested: number | null;
  createdAt: Date;
  dueDate: Date | null;
  deliveryMode: string | null;
  deliveryCity: string | null;
  deliveryProvince: string | null;
  deliveryAddress?: string | null;
  deliveryNotes: string | null;
  buyerCompany?: { name: string } | null;
  items: Item[];
  order: {
    orderNumber: string;
    buyerOrderNumber?: string | null;
    fulfillmentStatus: string;
    issuedAt: Date;
    promisedDate: Date | null;
    deliveries?: Array<{
      sequence: number;
      status: string;
      remitoNumber: string | null;
      dispatchedAt: Date;
      receivedAt: Date | null;
      items: Array<{
        productName: string;
        unit: string | null;
        quantityDispatched: number;
        quantityReceived: number | null;
        quantityRejected: number | null;
      }>;
    }>;
  } | null;
};

const DELIVERY_STATUS: Record<string, string> = {
  IN_TRANSIT: 'en camino',
  RECEIVED: 'recibida conforme',
  RECEIVED_WITH_DIFFERENCES: 'recibida con diferencias',
  REJECTED: 'rechazada',
};

const day = (value: Date | null | undefined) =>
  value ? value.toISOString().slice(0, 10) : null;

const round = (value: number) => Math.round(value * 10000) / 10000;

const clip = (value: string | null | undefined, max = 400) =>
  value?.trim() ? value.trim().slice(0, max) : null;

export function requestFacts(
  request: FactsRequest,
  quotes: FactsQuote[],
  audience: 'buyer' | 'seller',
) {
  const items = request.items.length
    ? request.items
    : [
        {
          id: '',
          productName: request.productName ?? request.title,
          quantity: request.quantityRequested,
          unit: null,
          specifications: null,
        },
      ];
  return {
    solicitud: {
      codigoOperacion: request.traceCode ?? null,
      titulo: request.title,
      estado: REQUEST_STATUS[request.status] ?? request.status,
      creada: day(request.createdAt),
      fechaLimiteEntrega: day(request.dueDate),
      entrega: {
        ciudad: request.deliveryCity,
        provincia: request.deliveryProvince,
        modo: request.deliveryMode,
        notas: clip(request.deliveryNotes, 300),
      },
      ...(audience === 'seller'
        ? { comprador: request.buyerCompany?.name ?? null }
        : {}),
      detalle: clip(request.description, 800),
      productos: items.map((item, index) => ({
        n: index + 1,
        producto: item.productName,
        cantidad: item.quantity,
        unidad: item.unit,
        especificaciones: clip(item.specifications),
      })),
      ordenDeCompra: request.order
        ? {
            numero: request.order.orderNumber,
            numeroDelComprador: request.order.buyerOrderNumber ?? null,
            estado:
              FULFILLMENT[request.order.fulfillmentStatus] ??
              request.order.fulfillmentStatus,
            emitida: day(request.order.issuedAt),
            entregaPrometida: day(request.order.promisedDate),
            entregas: request.order.deliveries?.map((delivery) => ({
              numero: `E${String(delivery.sequence).padStart(2, '0')}`,
              estado: DELIVERY_STATUS[delivery.status] ?? delivery.status,
              remito: delivery.remitoNumber,
              despachada: day(delivery.dispatchedAt),
              recibida: day(delivery.receivedAt),
              productos: delivery.items.map((item) => ({
                producto: item.productName,
                unidad: item.unit,
                despachado: item.quantityDispatched,
                recibidoConforme: item.quantityReceived,
                rechazado: item.quantityRejected,
              })),
            })),
          }
        : null,
    },
    cotizaciones: quotes.map((quote) => quoteFacts(quote, items, audience)),
  };
}

function quoteFacts(
  quote: FactsQuote,
  items: Item[],
  audience: 'buyer' | 'seller',
) {
  const byItem = new Map(quote.items.map((line) => [line.requestItemId, line]));
  const productos = quote.items.length
    ? items.map((item) => {
        const line = byItem.get(item.id);
        if (!line) return { producto: item.productName, cotizado: false };
        const unavailable = line.availability === 'UNAVAILABLE';
        const price = unavailable ? null : line.unitPrice;
        const net = unavailable ? null : (line.netUnitPrice ?? null);
        const subtotal =
          price != null && item.quantity ? round(price * item.quantity) : null;
        return {
          producto: item.productName,
          cantidad: item.quantity,
          unidad: item.unit,
          disponibilidad: AVAILABILITY[line.availability] ?? line.availability,
          ...(audience === 'buyer'
            ? { precioUnitario: price, subtotal }
            : {
                precioNetoUnitario: net,
                precioClienteUnitario: price,
                subtotalNeto:
                  net != null && item.quantity
                    ? round(net * item.quantity)
                    : null,
                subtotalCliente: subtotal,
              }),
          nota: clip(line.note, 300),
        };
      })
    : null;
  return {
    proveedor: quote.supplierCompany.name,
    estado: QUOTE_STATUS[quote.status] ?? quote.status,
    moneda: quote.currency,
    ...(audience === 'buyer'
      ? { total: quote.amount }
      : { totalNeto: quote.netAmount ?? null, totalCliente: quote.amount }),
    plazoEntregaDias: quote.leadTimeDays,
    condicionesDePago: clip(quote.paymentTerms, 300),
    validaHasta: day(quote.validUntil),
    pedidoMinimo: quote.minimumOrder,
    comentarioTecnico: clip(quote.technicalComment, 600),
    enviada: day(quote.createdAt),
    ultimaActualizacion: day(quote.updatedAt),
    productos,
  };
}
