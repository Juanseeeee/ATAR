/**
 * Qué falta para terminar cada compra, del lado del comprador y del proveedor.
 *
 * Flujo: el comprador adjudica → emite la orden de compra → el proveedor la
 * confirma → prepara → despacha → entrega → el comprador confirma la
 * recepción y la operación se cierra. Un mismo texto se usa en las alertas
 * de arriba, en el menú y en el detalle de cada pedido.
 */

export type OrderStepTone = 'action' | 'waiting' | 'done';

export type OrderStep = {
  tone: OrderStepTone;
  title: string;
  text: string;
  /** Va en la franja de alertas de toda la plataforma. */
  alert: boolean;
  cta?: { label: string; href: string };
};

type FulfillmentStatus = 'ISSUED' | 'CONFIRMED' | 'IN_PRODUCTION' | 'DISPATCHED' | 'DELIVERED';

export type BuyerOrderFacts = {
  id: string;
  title: string;
  status: string;
  awardedQuoteId?: string | null;
  order?: { fulfillmentStatus: FulfillmentStatus | string } | null;
};

export type SupplierOrderFacts = {
  requestId: string;
  quoteId: string;
  title: string;
  buyerName?: string | null;
  requestStatus: string;
  fulfillmentStatus: FulfillmentStatus | string | null;
};

/** Lo que tiene que hacer el proveedor para avanzar, según la etapa. */
export const SUPPLIER_NEXT_ACTION: Partial<Record<string, { action: string; label: string }>> = {
  ISSUED: { action: 'CONFIRM_ORDER', label: 'Confirmar orden de compra' },
  CONFIRMED: { action: 'START_PRODUCTION', label: 'Iniciar preparación' },
  IN_PRODUCTION: { action: 'MARK_DISPATCHED', label: 'Marcar como despachado' },
  DISPATCHED: { action: 'MARK_DELIVERED', label: 'Marcar como entregado' },
};

export function buyerOrderStep(request: BuyerOrderFacts): OrderStep | null {
  const href = `/dashboard/comprador/solicitudes/${request.id}`;
  if (request.status === 'COMPLETED') {
    return {
      tone: 'done',
      alert: false,
      title: 'Operación completada',
      text: 'Confirmaste la recepción y la compra quedó cerrada.',
    };
  }
  if (!request.awardedQuoteId || request.status === 'CANCELLED') return null;

  if (request.status === 'AWARDED' || request.status === 'NEGOTIATING') {
    return {
      tone: 'action',
      alert: true,
      title: 'Falta emitir la orden de compra',
      text: `Asignaste la compra de “${request.title}”. Emití la orden de compra: sin ella el proveedor no puede empezar a preparar el pedido.`,
      cta: { label: 'Emitir orden de compra', href: `${href}?emitir=1` },
    };
  }

  switch (request.order?.fulfillmentStatus) {
    case 'ISSUED':
      return {
        tone: 'waiting',
        alert: false,
        title: 'Orden de compra enviada',
        text: 'Esperando que el proveedor confirme la orden. Te avisamos apenas lo haga.',
      };
    case 'CONFIRMED':
      return {
        tone: 'waiting',
        alert: false,
        title: 'El proveedor confirmó la orden',
        text: 'Ya está en marcha. Te avisamos cuando empiece a prepararlo y cuando lo despache.',
      };
    case 'IN_PRODUCTION':
      return {
        tone: 'waiting',
        alert: false,
        title: 'Pedido en preparación',
        text: 'El proveedor está preparando tu pedido. Te avisamos cuando lo despache.',
      };
    case 'DISPATCHED':
      return {
        tone: 'waiting',
        alert: false,
        title: 'Pedido en camino',
        text: 'El proveedor lo despachó. Cuando lo recibas, vas a poder confirmar la recepción acá.',
      };
    case 'DELIVERED':
      return {
        tone: 'action',
        alert: true,
        title: 'Confirmá que recibiste el pedido',
        text: `El proveedor marcó “${request.title}” como entregado. Confirmá la recepción para cerrar la operación.`,
        cta: { label: 'Confirmar recepción', href },
      };
    default:
      return null;
  }
}

export function supplierOrderStep(facts: SupplierOrderFacts): OrderStep | null {
  const orderHref = `/dashboard/proveedor/pedidos/${facts.requestId}`;
  const buyer = facts.buyerName ?? 'El comprador';
  if (facts.requestStatus === 'COMPLETED') {
    return {
      tone: 'done',
      alert: false,
      title: 'Operación completada',
      text: `${buyer} confirmó la recepción. La venta quedó cerrada.`,
    };
  }
  if (facts.requestStatus === 'CANCELLED') return null;

  if (!facts.fulfillmentStatus) {
    return {
      tone: 'waiting',
      alert: true,
      title: 'Ganaste: falta la orden de compra',
      text: `${buyer} te asignó “${facts.title}”. Todavía tiene que emitir la orden de compra; te avisamos apenas llegue para que empieces.`,
      cta: { label: 'Ver cotización', href: `/dashboard/proveedor/cotizaciones/${facts.quoteId}` },
    };
  }

  switch (facts.fulfillmentStatus) {
    case 'ISSUED':
      return {
        tone: 'action',
        alert: true,
        title: 'Recibiste la orden de compra',
        text: `${buyer} emitió la orden de compra de “${facts.title}”. Confirmala para empezar.`,
        cta: { label: 'Confirmar orden', href: orderHref },
      };
    case 'CONFIRMED':
      return {
        tone: 'action',
        alert: true,
        title: 'Empezá a preparar el pedido',
        text: `Confirmaste la orden de “${facts.title}”. Avisale a ${buyer} cuando empieces a prepararlo.`,
        cta: { label: 'Iniciar preparación', href: orderHref },
      };
    case 'IN_PRODUCTION':
      return {
        tone: 'action',
        alert: true,
        title: 'Cuando lo despaches, marcalo',
        text: `“${facts.title}” está en preparación. Marcalo como despachado cuando salga.`,
        cta: { label: 'Marcar despachado', href: orderHref },
      };
    case 'DISPATCHED':
      return {
        tone: 'action',
        alert: true,
        title: 'Confirmá la entrega',
        text: `“${facts.title}” está en camino. Marcalo como entregado cuando llegue a destino.`,
        cta: { label: 'Marcar entregado', href: orderHref },
      };
    case 'DELIVERED':
      return {
        tone: 'waiting',
        alert: false,
        title: 'Esperando la confirmación del comprador',
        text: `Marcaste “${facts.title}” como entregado. Falta que ${buyer} confirme la recepción para cerrar la operación.`,
      };
    default:
      return null;
  }
}
