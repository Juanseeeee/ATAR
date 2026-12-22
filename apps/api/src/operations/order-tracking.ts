/**
 * Calculo puro del cumplimiento de una orden de compra: cruza la OC con los
 * despachos (remitos), las recepciones del comprador y las facturas, y arma
 * las alertas de diferencias. Sin base de datos, para poder probarlo solo.
 */

export const MAIN_LINE = 'main';

export type OrderLine = {
  key: string;
  requestItemId: string | null;
  product: string;
  unit: string | null;
  /** Cantidad comprada (null si la solicitud no la tenia). */
  ordered: number | null;
  /** Precio unitario que paga el comprador. */
  unitPrice: number | null;
  /** Precio unitario neto del vendedor (base de la comision). */
  netUnitPrice: number | null;
};

type RequestLike = {
  title: string;
  productName?: string | null;
  quantityRequested?: number | null;
  items: Array<{
    id: string;
    productName: string;
    quantity: number | null;
    unit: string | null;
    position: number;
  }>;
};

type QuoteLike = {
  amount: number | null;
  netAmount?: number | null;
  items: Array<{
    requestItemId: string;
    availability: string;
    unitPrice: number | null;
    netUnitPrice?: number | null;
  }>;
};

/** Renglones que efectivamente se compraron (la oferta aceptada). */
export function buildOrderLines(
  request: RequestLike,
  quote: QuoteLike,
): OrderLine[] {
  const ratio =
    typeof quote.amount === 'number' &&
    typeof quote.netAmount === 'number' &&
    quote.amount > 0
      ? quote.netAmount / quote.amount
      : 1;

  if (request.items.length === 0) {
    // Sin cantidad: se compra "1 lote" por el total.
    const ordered = request.quantityRequested || 1;
    const unitPrice =
      typeof quote.amount === 'number' ? quote.amount / ordered : null;
    const netUnitPrice =
      typeof quote.netAmount === 'number'
        ? quote.netAmount / ordered
        : unitPrice !== null
          ? unitPrice * ratio
          : null;
    return [
      {
        key: MAIN_LINE,
        requestItemId: null,
        product: request.productName || request.title,
        unit: request.quantityRequested ? null : 'lote',
        ordered,
        unitPrice,
        netUnitPrice,
      },
    ];
  }

  const quoted = new Map(quote.items.map((item) => [item.requestItemId, item]));
  const lines = [...request.items]
    .sort((a, b) => a.position - b.position)
    .flatMap((item): OrderLine[] => {
      const quoteItem = quoted.get(item.id);
      // Si la oferta tiene renglones, solo cuenta lo que cotizo.
      if (
        quote.items.length > 0 &&
        (!quoteItem || quoteItem.availability === 'UNAVAILABLE')
      ) {
        return [];
      }
      const unitPrice = quoteItem?.unitPrice ?? null;
      return [
        {
          key: item.id,
          requestItemId: item.id,
          product: item.productName,
          unit: item.quantity ? item.unit : 'lote',
          ordered: item.quantity || 1,
          unitPrice,
          netUnitPrice:
            quoteItem?.netUnitPrice ??
            (unitPrice !== null ? unitPrice * ratio : null),
        },
      ];
    });

  // Oferta vieja con un solo total: se reparte en partes iguales por unidad.
  if (
    lines.every((line) => line.unitPrice === null) &&
    typeof quote.amount === 'number'
  ) {
    const totalUnits = lines.reduce(
      (sum, line) => sum + (line.ordered ?? 0),
      0,
    );
    if (totalUnits > 0) {
      const unitPrice = quote.amount / totalUnits;
      return lines.map((line) => ({
        ...line,
        unitPrice,
        netUnitPrice: unitPrice * ratio,
      }));
    }
  }
  return lines;
}

export type DeliveryLike = {
  id: string;
  sequence: number;
  status: 'IN_TRANSIT' | 'RECEIVED' | 'RECEIVED_WITH_DIFFERENCES' | 'REJECTED';
  dispatchedAt: Date;
  receivedAt: Date | null;
  items: Array<{
    lineKey: string;
    quantityDispatched: number;
    quantityReceived: number | null;
    quantityRejected: number | null;
  }>;
};

export type InvoiceLike = {
  id: string;
  kind: 'INVOICE' | 'CREDIT_NOTE';
  number: string;
  currency: string;
  netAmount: number;
  referencesOrder: boolean;
  supplierTaxId: string | null;
  buyerTaxId: string | null;
  items: Array<{
    lineKey: string | null;
    quantity: number | null;
    unitPrice: number | null;
  }>;
};

export type LineProgress = OrderLine & {
  dispatched: number;
  inTransit: number;
  received: number;
  rejected: number;
  missing: number;
  invoiced: number;
  /** Saldo: comprado - recibido conforme. */
  pending: number;
  /** Lo que todavia se puede despachar: comprado - recibido - en camino. */
  toDispatch: number | null;
};

export type TrackingState =
  | 'PENDING_APPROVAL'
  | 'IN_PREPARATION'
  | 'IN_TRANSIT'
  | 'PARTIAL'
  | 'COMPLETED';

export type TrackingAlert = {
  code: string;
  severity: 'info' | 'warning' | 'danger';
  message: string;
  /** Solo para ATAR (no se muestra al comprador ni al proveedor). */
  adminOnly?: boolean;
};

export type TrackingSummary = {
  lines: LineProgress[];
  percent: number;
  state: TrackingState;
  delayed: boolean;
  orderedValue: number | null;
  receivedValue: number;
  orderedNetValue: number | null;
  receivedNetValue: number;
  invoicedNet: number;
  alerts: TrackingAlert[];
};

const round = (value: number) => Math.round(value * 1000) / 1000;

export function formatQty(value: number) {
  return value.toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

function digits(value: string | null | undefined) {
  return (value ?? '').replace(/\D/g, '');
}

const DAY = 24 * 60 * 60 * 1000;

export function deliveryValue(
  lines: OrderLine[],
  items: Array<{ lineKey: string; quantity: number }>,
  price: 'unitPrice' | 'netUnitPrice',
) {
  const byKey = new Map(lines.map((line) => [line.key, line]));
  return items.reduce(
    (sum, item) =>
      sum + item.quantity * (byKey.get(item.lineKey)?.[price] ?? 0),
    0,
  );
}

export function computeTracking(params: {
  lines: OrderLine[];
  deliveries: DeliveryLike[];
  invoices: InvoiceLike[];
  fulfillmentStatus: string;
  requestStatus: string;
  promisedDate: Date | null;
  currency: string;
  supplierTaxId?: string | null;
  buyerTaxId?: string | null;
  now?: Date;
}): TrackingSummary {
  const now = params.now ?? new Date();
  const alerts: TrackingAlert[] = [];

  const lines: LineProgress[] = params.lines.map((line) => {
    let dispatched = 0;
    let inTransit = 0;
    let received = 0;
    let rejected = 0;
    for (const delivery of params.deliveries) {
      for (const item of delivery.items) {
        if (item.lineKey !== line.key) continue;
        dispatched += item.quantityDispatched;
        if (delivery.status === 'IN_TRANSIT') {
          inTransit += item.quantityDispatched;
        } else {
          received += item.quantityReceived ?? 0;
          rejected += item.quantityRejected ?? 0;
        }
      }
    }
    let invoiced = 0;
    for (const invoice of params.invoices) {
      for (const item of invoice.items) {
        if (item.lineKey !== line.key || item.quantity === null) continue;
        invoiced +=
          invoice.kind === 'CREDIT_NOTE' ? -item.quantity : item.quantity;
      }
    }
    const missing = Math.max(0, dispatched - inTransit - received - rejected);
    const pending =
      line.ordered !== null ? Math.max(0, line.ordered - received) : 0;
    const toDispatch =
      line.ordered !== null
        ? Math.max(0, line.ordered - received - inTransit)
        : null;
    return {
      ...line,
      dispatched: round(dispatched),
      inTransit: round(inTransit),
      received: round(received),
      rejected: round(rejected),
      missing: round(missing),
      invoiced: round(invoiced),
      pending: round(pending),
      toDispatch: toDispatch === null ? null : round(toDispatch),
    };
  });

  // Avance: ponderado por importe si hay precios; si no, por renglon.
  const weights = lines.map((line) =>
    line.ordered && line.unitPrice !== null
      ? line.ordered * line.unitPrice
      : line.ordered
        ? 1
        : 0,
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const completedRequest = params.requestStatus === 'COMPLETED';
  const percent =
    completedRequest && totalWeight === 0
      ? 100
      : totalWeight > 0
        ? Math.round(
            (lines.reduce(
              (sum, line, index) =>
                sum +
                (line.ordered ? Math.min(1, line.received / line.ordered) : 0) *
                  weights[index],
              0,
            ) /
              totalWeight) *
              100,
          )
        : 0;

  const allReceived =
    lines.length > 0 &&
    lines.every(
      (line) => line.ordered !== null && line.received >= line.ordered,
    );
  const anyReceived = lines.some((line) => line.received > 0);
  const anyInTransit = lines.some((line) => line.inTransit > 0);
  const state: TrackingState =
    completedRequest || allReceived
      ? 'COMPLETED'
      : anyReceived
        ? 'PARTIAL'
        : anyInTransit
          ? 'IN_TRANSIT'
          : params.fulfillmentStatus === 'ISSUED'
            ? 'PENDING_APPROVAL'
            : 'IN_PREPARATION';
  const delayed =
    state !== 'COMPLETED' &&
    !!params.promisedDate &&
    params.promisedDate.getTime() < now.getTime();

  const orderedValue = lines.every(
    (line) => line.ordered !== null && line.unitPrice !== null,
  )
    ? lines.reduce(
        (sum, line) => sum + (line.ordered ?? 0) * (line.unitPrice ?? 0),
        0,
      )
    : null;
  const orderedNetValue = lines.every(
    (line) => line.ordered !== null && line.netUnitPrice !== null,
  )
    ? lines.reduce(
        (sum, line) => sum + (line.ordered ?? 0) * (line.netUnitPrice ?? 0),
        0,
      )
    : null;
  const receivedValue = lines.reduce(
    (sum, line) => sum + line.received * (line.unitPrice ?? 0),
    0,
  );
  const receivedNetValue = lines.reduce(
    (sum, line) => sum + line.received * (line.netUnitPrice ?? 0),
    0,
  );
  const invoicedNet = params.invoices.reduce(
    (sum, invoice) =>
      sum +
      (invoice.kind === 'CREDIT_NOTE' ? -invoice.netAmount : invoice.netAmount),
    0,
  );

  // ---------------------------------------------------------------- alertas
  const byKey = new Map(lines.map((line) => [line.key, line]));
  for (const delivery of params.deliveries) {
    const code = `E${String(delivery.sequence).padStart(2, '0')}`;
    if (delivery.status === 'IN_TRANSIT') {
      const days = Math.floor(
        (now.getTime() - delivery.dispatchedAt.getTime()) / DAY,
      );
      if (days >= 3) {
        alerts.push({
          code: 'RECEIPT_PENDING',
          severity: 'warning',
          message: `La entrega ${code} salió hace ${days} días y el comprador todavía no confirmó la recepción.`,
        });
      }
      continue;
    }
    for (const item of delivery.items) {
      const line = byKey.get(item.lineKey);
      const received = item.quantityReceived ?? 0;
      const rejected = item.quantityRejected ?? 0;
      const missing = item.quantityDispatched - received - rejected;
      const unit = line?.unit ? ` ${line.unit}` : '';
      const product = line?.product ?? 'producto';
      if (rejected > 0) {
        alerts.push({
          code: 'DELIVERY_REJECTED',
          severity: 'danger',
          message: `Entrega ${code}: el comprador rechazó ${formatQty(rejected)}${unit} de ${product}.`,
        });
      }
      if (missing > 0.0001) {
        alerts.push({
          code: 'DELIVERY_SHORT',
          severity: 'danger',
          message: `Entrega ${code}: llegaron ${formatQty(received + rejected)} de ${formatQty(item.quantityDispatched)}${unit} de ${product} (faltan ${formatQty(missing)}).`,
        });
      }
    }
  }

  for (const line of lines) {
    const unit = line.unit ? ` ${line.unit}` : '';
    const shipped = line.received + line.inTransit;
    if (line.invoiced > shipped + 0.0001) {
      alerts.push({
        code: 'INVOICED_OVER_RECEIVED',
        severity: 'danger',
        message: `${line.product}: hay ${formatQty(line.invoiced)}${unit} facturados y solo ${formatQty(shipped)} entregados.`,
      });
    }
    if (line.ordered !== null && line.dispatched > line.ordered * 1.0001) {
      alerts.push({
        code: 'OVER_DISPATCH',
        severity: 'info',
        message: `${line.product}: se despacharon ${formatQty(line.dispatched)}${unit} sobre ${formatQty(line.ordered)} comprados.`,
      });
    }
  }

  // Remito sin factura: lo recibido hace mas de 5 dias sin facturar.
  const oldReceived = params.deliveries.filter(
    (delivery) =>
      delivery.status !== 'IN_TRANSIT' &&
      delivery.receivedAt &&
      now.getTime() - delivery.receivedAt.getTime() >= 5 * DAY,
  );
  if (oldReceived.length > 0) {
    const uninvoiced = lines.filter(
      (line) => line.received - line.invoiced > 0.0001,
    );
    if (uninvoiced.length > 0) {
      const detail = uninvoiced
        .map(
          (line) =>
            `${formatQty(line.received - line.invoiced)}${line.unit ? ` ${line.unit}` : ''} de ${line.product}`,
        )
        .join(', ');
      alerts.push({
        code: 'MISSING_INVOICE',
        severity: 'warning',
        message: `Falta registrar la factura de lo ya recibido: ${detail}.`,
      });
    }
  }

  const supplierTax = digits(params.supplierTaxId);
  const buyerTax = digits(params.buyerTaxId);
  for (const invoice of params.invoices) {
    const label =
      invoice.kind === 'CREDIT_NOTE'
        ? `La nota de crédito ${invoice.number}`
        : `La factura ${invoice.number}`;
    if (invoice.currency !== params.currency) {
      alerts.push({
        code: 'INVOICE_CURRENCY',
        severity: 'warning',
        message: `${label} está en ${invoice.currency} y la orden en ${params.currency}.`,
      });
    }
    if (
      supplierTax &&
      digits(invoice.supplierTaxId) &&
      digits(invoice.supplierTaxId) !== supplierTax
    ) {
      alerts.push({
        code: 'INVOICE_SUPPLIER_TAX',
        severity: 'danger',
        message: `${label} tiene un CUIT de emisor distinto al del proveedor.`,
      });
    }
    if (
      buyerTax &&
      digits(invoice.buyerTaxId) &&
      digits(invoice.buyerTaxId) !== buyerTax
    ) {
      alerts.push({
        code: 'INVOICE_BUYER_TAX',
        severity: 'danger',
        message: `${label} está emitida a un CUIT distinto al del comprador.`,
      });
    }
    if (!invoice.referencesOrder && invoice.kind === 'INVOICE') {
      alerts.push({
        code: 'INVOICE_NO_REFERENCE',
        severity: 'info',
        message: `${label} no menciona el código de la operación ni de la orden de compra.`,
      });
    }
    // Precio: cada renglon facturado contra el precio de la orden (2% de
    // tolerancia). Fletes u otros conceptos aparte no cuentan (no son de la OC).
    if (invoice.kind === 'INVOICE') {
      const mapped = invoice.items.filter((item) => item.lineKey);
      const withPrice = mapped.filter((item) => item.unitPrice !== null);
      for (const item of withPrice) {
        const line = byKey.get(item.lineKey ?? '');
        if (!line?.unitPrice) continue;
        if (
          Math.abs((item.unitPrice ?? 0) - line.unitPrice) / line.unitPrice >
          0.02
        ) {
          alerts.push({
            code: 'INVOICE_PRICE',
            severity: 'warning',
            message: `${label}: ${line.product} facturado a ${(item.unitPrice ?? 0).toLocaleString('es-AR', { maximumFractionDigits: 4 })} por unidad y en la orden figura a ${line.unitPrice.toLocaleString('es-AR', { maximumFractionDigits: 4 })}.`,
          });
        }
      }
      // Sin precios por renglon: el neto contra cantidades x precio de la orden,
      // solo si todo lo facturado es de la orden.
      if (
        withPrice.length === 0 &&
        mapped.length > 0 &&
        mapped.length === invoice.items.length
      ) {
        const expected = mapped.reduce(
          (sum, item) =>
            sum +
            (item.quantity ?? 0) *
              (byKey.get(item.lineKey ?? '')?.unitPrice ?? 0),
          0,
        );
        if (
          expected > 0 &&
          Math.abs(invoice.netAmount - expected) / expected > 0.02
        ) {
          alerts.push({
            code: 'INVOICE_AMOUNT',
            severity: 'warning',
            message: `${label} suma ${invoice.netAmount.toLocaleString('es-AR', { maximumFractionDigits: 2 })} neto y por la orden correspondían ${expected.toLocaleString('es-AR', { maximumFractionDigits: 2 })}.`,
          });
        }
      }
    }
    if (invoice.kind === 'CREDIT_NOTE') {
      alerts.push({
        code: 'CREDIT_NOTE',
        severity: 'info',
        adminOnly: true,
        message: `${label} (${invoice.netAmount.toLocaleString('es-AR', { maximumFractionDigits: 2 })} neto): revisar si corresponde ajustar la comisión.`,
      });
    }
  }

  if (delayed) {
    alerts.push({
      code: 'ORDER_OVERDUE',
      severity: 'danger',
      message: `La fecha de entrega prometida ya pasó y quedan saldos pendientes.`,
    });
  }

  return {
    lines,
    percent,
    state,
    delayed,
    orderedValue,
    receivedValue,
    orderedNetValue,
    receivedNetValue,
    invoicedNet,
    alerts,
  };
}

export const TRACKING_STATE_LABEL: Record<TrackingState, string> = {
  PENDING_APPROVAL: 'Pendiente de aprobación',
  IN_PREPARATION: 'En preparación',
  IN_TRANSIT: 'En camino',
  PARTIAL: 'Entrega parcial',
  COMPLETED: 'Completa',
};
