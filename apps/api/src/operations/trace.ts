/**
 * Numero unico de trazabilidad de una operacion y los codigos de sus
 * documentos. La consulta original es ATAR-2026-000158; de ahi cuelgan los
 * presupuestos (-P01), la orden de compra (-OC01) y cada entrega (-OC01-E01).
 */
export const TRACE_PREFIX = 'ATAR';

const pad = (value: number, size: number) => String(value).padStart(size, '0');

export function formatTraceCode(year: number, sequence: number) {
  return `${TRACE_PREFIX}-${year}-${pad(sequence, 6)}`;
}

export function quoteTraceCode(
  traceCode: string | null | undefined,
  sequence: number | null | undefined,
) {
  return traceCode && sequence ? `${traceCode}-P${pad(sequence, 2)}` : null;
}

/** Hoy cada solicitud tiene una sola orden de compra: siempre OC01. */
export function orderTraceCode(traceCode: string | null | undefined) {
  return traceCode ? `${traceCode}-OC01` : null;
}

export function deliveryTraceCode(
  traceCode: string | null | undefined,
  sequence: number,
) {
  const suffix = `E${pad(sequence, 2)}`;
  const order = orderTraceCode(traceCode);
  return order ? `${order}-${suffix}` : suffix;
}

/** Leyenda que el proveedor debe incluir en su factura y su remito. */
export function invoiceLegend(
  traceCode: string | null | undefined,
  buyerOrderNumber?: string | null,
) {
  if (!traceCode) return null;
  const lines = [
    'Referencia ATAR',
    `Operación ${traceCode}`,
    `Orden de compra ${orderTraceCode(traceCode)}`,
  ];
  if (buyerOrderNumber) lines.push(`OC del cliente ${buyerOrderNumber}`);
  return lines.join('\n');
}
