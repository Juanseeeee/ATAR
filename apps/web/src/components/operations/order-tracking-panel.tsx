'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import { LoadingState } from '@/components/ui/spinner';
import {
  atarApi,
  type ConfirmReceiptPayload,
  type OperationDeliveryRecord,
  type OperationTrackingRecord,
  type RegisterInvoicePayload,
} from '@/lib/atar-api';
import { openBlob, prepareFileWindow } from '@/lib/open-file';
import { DispatchForm } from './dispatch-form';
import { InvoiceForm } from './invoice-form';
import {
  DELIVERY_TONE,
  OPERATION_FILE_ACCEPT,
  STATE_TONE,
  dateTime,
  money,
  qty,
  readOperationFile,
  receiptLink,
  shortDate,
} from './operation-utils';
import { ReceiptForm } from './receipt-form';

const ALERT_TONE = {
  info: 'border-sky-200 bg-sky-50 text-sky-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  danger: 'border-rose-200 bg-rose-50 text-rose-800',
};

const DOC_LABEL = {
  REMITO: 'Remito',
  INVOICE: 'Factura',
  CREDIT_NOTE: 'Nota de crédito',
  RECEIPT_EVIDENCE: 'Foto de la recepción',
};

type Mode =
  | { kind: 'none' }
  | { kind: 'dispatch' }
  | { kind: 'receipt'; deliveryId: string }
  | { kind: 'invoice'; invoiceKind: 'INVOICE' | 'CREDIT_NOTE' }
  | { kind: 'close' };

/**
 * Seguimiento de la orden de compra con trazabilidad: codigo de la operacion,
 * avance por producto (comprado / despachado / recibido / facturado / saldo),
 * entregas parciales con su QR de recepcion, facturas y alertas de
 * diferencias. Cada lado ve sus acciones; ATAR ve ademas la comision.
 */
export function OrderTrackingPanel({
  requestId,
  onChanged,
  refreshKey,
  className = '',
}: {
  requestId: string;
  onChanged?: () => void;
  /** Cuando cambia (la pagina se actualizo por otro lado), recarga el seguimiento. */
  refreshKey?: string;
  className?: string;
}) {
  const { session } = useAuth();
  const token = session?.accessToken;
  const [tracking, setTracking] = useState<OperationTrackingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'none' });
  const [busy, setBusy] = useState(false);
  const [closeReason, setCloseReason] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data = await atarApi.getOperationTracking(requestId, token);
      setTracking(data);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No se pudo cargar el seguimiento.');
    } finally {
      setLoading(false);
    }
  }, [requestId, token]);

  useEffect(() => {
    // Diferido a una microtarea: la carga actualiza estado de forma asíncrona.
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
    };
  }, [load, refreshKey]);

  async function run(action: () => Promise<OperationTrackingRecord | { tracking: OperationTrackingRecord }>, done: string) {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);
      const result = await action();
      setTracking('tracking' in result ? result.tracking : result);
      setMode({ kind: 'none' });
      setMessage(done);
      onChanged?.();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
    }
  }

  async function openFile(loader: () => Promise<{ blob: Blob; fileName: string }>) {
    const target = prepareFileWindow();
    try {
      const { blob, fileName } = await loader();
      openBlob(blob, fileName, target);
    } catch (fileError) {
      target?.close();
      setError(fileError instanceof Error ? fileError.message : 'No se pudo abrir el archivo.');
    }
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setError('No se pudo copiar. Copialo a mano: ' + text);
    }
  }

  if (!token) return null;
  if (loading && !tracking) {
    return (
      <section className={`rounded-[16px] border border-slate-300 bg-white ${className}`}>
        <LoadingState label="Cargando el seguimiento…" />
      </section>
    );
  }
  if (!tracking) {
    return error ? (
      <section className={`rounded-[16px] border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 ${className}`}>{error}</section>
    ) : null;
  }

  const t = tracking;
  const { viewer } = t;
  const active = t.requestStatus === 'ORDER_ISSUED';
  const inTransit = t.deliveries.some((delivery) => delivery.status === 'IN_TRANSIT');
  const canDispatch =
    viewer.supplier && active && t.fulfillmentStatus !== 'ISSUED' && t.lines.some((line) => (line.toDispatch ?? 1) > 0);
  const anyReceived = t.lines.some((line) => line.received > 0);

  function deliveryActions(delivery: OperationDeliveryRecord) {
    const link = receiptLink(delivery.receiptToken);
    const whatsapp = `https://wa.me/?text=${encodeURIComponent(
      `Entrega ${delivery.code} de ${t.supplier.name}: confirmá la recepción acá ${link}`,
    )}`;
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        {viewer.buyer && delivery.status === 'IN_TRANSIT' && active ? (
          <button
            className="inline-flex h-10 items-center rounded-[10px] bg-emerald-600 px-4 text-[13px] font-bold text-white hover:bg-emerald-700"
            onClick={() => setMode({ kind: 'receipt', deliveryId: delivery.id })}
            type="button"
          >
            Confirmar recepción
          </button>
        ) : null}
        {viewer.buyer && delivery.status !== 'IN_TRANSIT' ? (
          <button
            className="inline-flex h-10 items-center rounded-[10px] border border-slate-300 px-3 text-[13px] font-semibold text-slate-700"
            onClick={() => setMode({ kind: 'receipt', deliveryId: delivery.id })}
            type="button"
          >
            Corregir recepción
          </button>
        ) : null}
        {delivery.status === 'IN_TRANSIT' && (viewer.buyer || viewer.supplier) ? (
          <>
            <button
              className="inline-flex h-10 items-center rounded-[10px] border border-slate-300 px-3 text-[13px] font-semibold text-slate-700"
              onClick={() => void copy(link, delivery.id)}
              type="button"
            >
              {copied === delivery.id ? '¡Enlace copiado!' : 'Copiar enlace de recepción'}
            </button>
            <a
              className="inline-flex h-10 items-center rounded-[10px] border border-slate-300 px-3 text-[13px] font-semibold text-slate-700"
              href={whatsapp}
              rel="noreferrer"
              target="_blank"
            >
              Enviar por WhatsApp
            </a>
          </>
        ) : null}
        <button
          className="inline-flex h-10 items-center rounded-[10px] border border-slate-300 px-3 text-[13px] font-semibold text-slate-700"
          onClick={() => void openFile(() => atarApi.getDeliveryPdf(delivery.id, token!))}
          type="button"
        >
          Constancia con QR (PDF)
        </button>
        {viewer.supplier ? (
          <label className="inline-flex h-10 cursor-pointer items-center rounded-[10px] border border-slate-300 px-3 text-[13px] font-semibold text-slate-700">
            Adjuntar remito
            <input
              accept={OPERATION_FILE_ACCEPT}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                void run(
                  async () => atarApi.attachRemito(delivery.id, await readOperationFile(file), token!),
                  'Remito adjuntado.',
                );
              }}
              type="file"
            />
          </label>
        ) : null}
      </div>
    );
  }

  return (
    <section id="entregas" className={`scroll-mt-24 rounded-[16px] border border-slate-300 bg-white p-4 sm:p-5 ${className}`}>
      {/* Encabezado: trazabilidad y avance */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-extrabold tracking-[-0.02em] text-slate-950">Seguimiento de la orden</h2>
          <p className="mt-1 text-[13px] text-slate-600">
            Operación <span className="font-semibold text-slate-900">{t.traceCode ?? '—'}</span>
            {' · '}OC <span className="font-semibold text-slate-900">{t.orderCode ?? t.orderNumber}</span>
            {t.buyerOrderNumber ? ` · OC del cliente ${t.buyerOrderNumber}` : ''}
          </p>
          <p className="text-[12px] text-slate-500">
            {t.buyer.name} ← {t.supplier.name}
            {t.promisedDate ? ` · Entrega prometida ${shortDate(t.promisedDate)}` : ''}
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-[12px] font-bold ${t.delayed ? 'bg-rose-100 text-rose-700' : STATE_TONE[t.state]}`}>
          {t.stateLabel}
        </span>
      </div>
      <div className="mt-3">
        <div className="flex items-center justify-between text-[12px] font-semibold text-slate-600">
          <span>Cumplimiento</span>
          <span>{t.percent}%</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${t.percent}%` }} />
        </div>
      </div>

      {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{error}</p> : null}
      {message ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{message}</p> : null}

      {t.alerts.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {t.alerts.map((alert, index) => (
            <li key={`${alert.code}-${index}`} className={`rounded-lg border px-3 py-2 text-[13px] ${ALERT_TONE[alert.severity]}`}>
              {alert.message}
            </li>
          ))}
        </ul>
      ) : null}

      {/* Avance por producto */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[560px] text-left text-[13px]">
          <thead className="bg-slate-50 text-[12px] text-slate-500">
            <tr>
              <th className="px-3 py-2 font-semibold">Producto</th>
              <th className="px-3 py-2 text-right font-semibold">Comprado</th>
              <th className="px-3 py-2 text-right font-semibold">Despachado</th>
              <th className="px-3 py-2 text-right font-semibold">Recibido</th>
              <th className="px-3 py-2 text-right font-semibold">Facturado</th>
              <th className="px-3 py-2 text-right font-semibold">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {t.lines.map((line) => (
              <tr key={line.key} className="border-t border-slate-100">
                <td className="px-3 py-2 text-slate-900">
                  {line.product}
                  {line.unit ? <span className="text-slate-400"> · {line.unit}</span> : null}
                </td>
                <td className="px-3 py-2 text-right">{qty(line.ordered)}</td>
                <td className="px-3 py-2 text-right">
                  {qty(line.dispatched)}
                  {line.inTransit > 0 ? <span className="block text-[11px] text-sky-600">{qty(line.inTransit)} en camino</span> : null}
                </td>
                <td className="px-3 py-2 text-right">
                  {qty(line.received)}
                  {line.rejected > 0 ? <span className="block text-[11px] text-rose-600">{qty(line.rejected)} rechazados</span> : null}
                </td>
                <td className="px-3 py-2 text-right">{qty(line.invoiced)}</td>
                <td className="px-3 py-2 text-right font-semibold">{qty(line.pending)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Economico: bonificacion (comprador) y comision (ATAR) */}
      {t.bonus || t.commission ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {t.bonus ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
              Bonificación ATAR acumulada en esta compra: <b>{money(t.bonus.amount, t.bonus.currency)}</b>
            </div>
          ) : null}
          {t.commission ? (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[13px] text-indigo-900">
              Comisión ATAR{t.commission.ratePercent !== null ? ` (${t.commission.ratePercent}%)` : ''}: generada{' '}
              <b>{money(t.commission.generated, t.commission.currency)}</b> de {money(t.commission.potential, t.commission.currency)}
              {t.commission.pending ? ` · pendiente ${money(t.commission.pending, t.commission.currency)}` : ''}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Leyenda para factura y remito */}
      {viewer.supplier && t.legend ? (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-slate-600">Incluí esta referencia en tu factura y remito</p>
            <button className="text-[12px] font-semibold text-indigo-600" onClick={() => void copy(t.legend!, 'legend')} type="button">
              {copied === 'legend' ? '¡Copiada!' : 'Copiar'}
            </button>
          </div>
          <pre className="mt-1 whitespace-pre-wrap font-sans text-[13px] text-slate-800">{t.legend}</pre>
        </div>
      ) : null}

      {/* Acciones principales */}
      <div className="mt-4 flex flex-wrap gap-2">
        {canDispatch && mode.kind !== 'dispatch' ? (
          <button
            className="inline-flex h-11 items-center rounded-xl bg-indigo-600 px-4 text-[14px] font-bold text-white hover:bg-indigo-500"
            onClick={() => setMode({ kind: 'dispatch' })}
            type="button"
          >
            Informar despacho
          </button>
        ) : null}
        {viewer.supplier ? (
          <>
            <button
              className="inline-flex h-11 items-center rounded-xl border border-slate-300 px-4 text-[14px] font-semibold text-slate-700"
              onClick={() => setMode({ kind: 'invoice', invoiceKind: 'INVOICE' })}
              type="button"
            >
              Registrar factura
            </button>
            <button
              className="inline-flex h-11 items-center rounded-xl border border-slate-300 px-4 text-[14px] font-semibold text-slate-700"
              onClick={() => setMode({ kind: 'invoice', invoiceKind: 'CREDIT_NOTE' })}
              type="button"
            >
              Nota de crédito
            </button>
          </>
        ) : null}
        {viewer.buyer && active && anyReceived && !inTransit && t.state !== 'COMPLETED' ? (
          <button
            className="inline-flex h-11 items-center rounded-xl border border-slate-300 px-4 text-[14px] font-semibold text-slate-700"
            onClick={() => setMode({ kind: 'close' })}
            type="button"
          >
            Cerrar con saldo pendiente
          </button>
        ) : null}
      </div>
      {viewer.supplier && t.fulfillmentStatus === 'ISSUED' && active ? (
        <p className="mt-2 text-[12px] text-slate-500">Confirmá la orden de compra para empezar a informar despachos.</p>
      ) : null}

      {mode.kind === 'dispatch' ? (
        <div className="mt-3">
          <DispatchForm
            lines={t.lines}
            onCancel={() => setMode({ kind: 'none' })}
            onSubmit={(payload) =>
              void run(
                () => atarApi.createDelivery(requestId, payload, token),
                'Despacho informado. Mandá la constancia con QR junto con el remito.',
              )
            }
            submitting={busy}
          />
        </div>
      ) : null}
      {mode.kind === 'invoice' ? (
        <div className="mt-3">
          <InvoiceForm
            currency={t.currency}
            kind={mode.invoiceKind}
            lines={t.lines}
            onCancel={() => setMode({ kind: 'none' })}
            onSubmit={(payload: RegisterInvoicePayload) =>
              void run(
                () => atarApi.registerInvoice(requestId, payload, token),
                payload.kind === 'CREDIT_NOTE' ? 'Nota de crédito registrada.' : 'Factura registrada.',
              )
            }
            requestId={requestId}
            submitting={busy}
            token={token}
          />
        </div>
      ) : null}
      {mode.kind === 'close' ? (
        <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-[14px] font-bold text-amber-900">Cerrar la orden con saldo pendiente</p>
          <p className="text-[13px] text-amber-900">
            La orden queda cumplida con lo recibido hasta ahora y el proveedor deja de entregar el saldo.
          </p>
          <input
            className="w-full rounded-[10px] border border-amber-300 bg-white px-3 py-2 text-[14px]"
            onChange={(event) => setCloseReason(event.target.value)}
            placeholder="Motivo (ej. ya no necesitamos el resto)"
            value={closeReason}
          />
          <div className="flex gap-2">
            <button
              className="inline-flex h-10 items-center rounded-[10px] bg-amber-600 px-4 text-[13px] font-bold text-white disabled:opacity-60"
              disabled={busy || closeReason.trim().length < 3}
              onClick={() =>
                void run(() => atarApi.closeOrderWithBalance(requestId, closeReason.trim(), token), 'Orden cerrada con saldo pendiente.')
              }
              type="button"
            >
              Cerrar orden
            </button>
            <button className="text-[13px] font-semibold text-slate-600" onClick={() => setMode({ kind: 'none' })} type="button">
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {/* Entregas */}
      <h3 className="mt-5 text-[15px] font-bold text-slate-950">Entregas ({t.deliveries.length})</h3>
      {t.deliveries.length === 0 ? (
        <p className="mt-2 text-[13px] text-slate-500">
          {viewer.supplier ? 'Cuando despaches, informalo acá (total o parcial).' : 'El proveedor todavía no informó despachos.'}
        </p>
      ) : (
        <ul className="mt-2 space-y-3">
          {t.deliveries.map((delivery) => (
            <li key={delivery.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[14px] font-bold text-slate-950">{delivery.code}</p>
                <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${DELIVERY_TONE[delivery.status]}`}>
                  {delivery.statusLabel}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-slate-500">
                Despachada {dateTime(delivery.dispatchedAt)}
                {delivery.remitoNumber ? ` · Remito ${delivery.remitoNumber}` : ''}
                {delivery.receivedAt
                  ? ` · Recibida ${dateTime(delivery.receivedAt)}${delivery.receivedByName ? ` por ${delivery.receivedByName}` : ''}${
                      delivery.receivedByDni ? ` (DNI ${delivery.receivedByDni})` : ''
                    }${delivery.receiptChannel === 'LINK' ? ' con el QR' : ''}`
                  : ''}
              </p>
              <ul className="mt-2 space-y-0.5 text-[13px] text-slate-700">
                {delivery.items.map((item) => (
                  <li key={item.lineKey}>
                    {item.product}: {qty(item.dispatched)} {item.unit ?? ''}
                    {item.received !== null ? ` → ${qty(item.received)} conforme` : ''}
                    {item.rejected ? `, ${qty(item.rejected)} rechazados` : ''}
                  </li>
                ))}
              </ul>
              {delivery.notes ? <p className="mt-1 text-[12px] text-slate-500">Proveedor: {delivery.notes}</p> : null}
              {delivery.receiptNotes ? <p className="mt-1 text-[12px] text-slate-600">Recepción: {delivery.receiptNotes}</p> : null}
              {delivery.documents.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {delivery.documents.map((document) => (
                    <button
                      key={document.id}
                      className="text-[12px] font-semibold text-indigo-600 hover:underline"
                      onClick={() => void openFile(() => atarApi.getOperationFile(document.id, token))}
                      type="button"
                    >
                      {DOC_LABEL[document.kind]}: {document.fileName}
                    </button>
                  ))}
                </div>
              ) : null}
              {mode.kind === 'receipt' && mode.deliveryId === delivery.id ? (
                <div className="mt-3">
                  <ReceiptForm
                    items={delivery.items.map((item) => ({
                      lineKey: item.lineKey,
                      product: item.product,
                      unit: item.unit,
                      dispatched: item.dispatched,
                    }))}
                    onCancel={() => setMode({ kind: 'none' })}
                    onSubmit={(payload: ConfirmReceiptPayload) =>
                      void run(() => atarApi.confirmDelivery(delivery.id, payload, token), 'Recepción registrada.')
                    }
                    requireIdentity={false}
                    submitting={busy}
                  />
                </div>
              ) : (
                deliveryActions(delivery)
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Facturas */}
      <h3 className="mt-5 text-[15px] font-bold text-slate-950">Facturas y notas de crédito ({t.invoices.length})</h3>
      {t.invoices.length === 0 ? (
        <p className="mt-2 text-[13px] text-slate-500">
          {viewer.supplier ? 'Registrá cada factura (subí el PDF y ATARIA lee los datos).' : 'Todavía no hay facturas registradas.'}
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {t.invoices.map((invoice) => (
            <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
              <div>
                <p className="font-semibold text-slate-900">
                  {invoice.kind === 'CREDIT_NOTE' ? 'Nota de crédito' : 'Factura'} {invoice.number}
                </p>
                <p className="text-[12px] text-slate-500">
                  {shortDate(invoice.issueDate)} · Neto {money(invoice.netAmount, invoice.currency)}
                  {invoice.cae ? ` · CAE ${invoice.cae}` : ''}
                  {invoice.referencesOrder ? ' · con referencia ATAR' : ''}
                </p>
              </div>
              <div className="flex gap-3">
                {invoice.document ? (
                  <button
                    className="text-[12px] font-semibold text-indigo-600"
                    onClick={() => void openFile(() => atarApi.getOperationFile(invoice.document!.id, token))}
                    type="button"
                  >
                    Ver archivo
                  </button>
                ) : null}
                {viewer.supplier || viewer.admin ? (
                  <button
                    className="text-[12px] font-semibold text-rose-600"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`¿Quitar el comprobante ${invoice.number}?`)) {
                        void run(() => atarApi.deleteInvoice(invoice.id, token), 'Comprobante quitado.');
                      }
                    }}
                    type="button"
                  >
                    Quitar
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
