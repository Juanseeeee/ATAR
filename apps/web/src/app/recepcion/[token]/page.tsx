'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { dateTime, DELIVERY_TONE, qty } from '@/components/operations/operation-utils';
import { ReceiptForm } from '@/components/operations/receipt-form';
import { LoadingState } from '@/components/ui/spinner';
import { atarApi, type ConfirmReceiptPayload, type PublicReceiptRecord } from '@/lib/atar-api';

/**
 * Recepcion de mercaderia por QR o enlace, sin usuario: quien recibe en el
 * deposito confirma lo que llego (conforme, con diferencias o rechazado) con
 * su nombre y DNI. Queda registrado con fecha y hora.
 */
export default function ReceiptPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params.token === 'string' ? params.token : '';
  const [receipt, setReceipt] = useState<PublicReceiptRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    atarApi
      .getPublicReceipt(token)
      .then(setReceipt)
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : 'El enlace no es válido.'))
      .finally(() => setLoading(false));
  }, [token]);

  async function submit(payload: ConfirmReceiptPayload) {
    try {
      setSubmitting(true);
      setError(null);
      setReceipt(await atarApi.confirmPublicReceipt(token, payload));
      setDone(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo registrar la recepción.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8">
      <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#1f5bff]">ATAR · Recepción de mercadería</p>
      {loading ? (
        <LoadingState label="Cargando la entrega…" />
      ) : !receipt ? (
        <p className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error ?? 'El enlace de recepción no es válido.'}
        </p>
      ) : (
        <>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">{receipt.code}</h1>
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 text-[14px]">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt className="text-slate-500">Orden de compra</dt>
              <dd className="font-semibold text-slate-900">
                {receipt.orderCode ?? '—'}
                {receipt.buyerOrderNumber ? ` (${receipt.buyerOrderNumber})` : ''}
              </dd>
              <dt className="text-slate-500">Proveedor</dt>
              <dd className="font-semibold text-slate-900">{receipt.supplierName}</dd>
              <dt className="text-slate-500">Cliente</dt>
              <dd className="text-slate-900">{receipt.buyerName}</dd>
              {receipt.remitoNumber ? (
                <>
                  <dt className="text-slate-500">Remito</dt>
                  <dd className="text-slate-900">{receipt.remitoNumber}</dd>
                </>
              ) : null}
              <dt className="text-slate-500">Despachada</dt>
              <dd className="text-slate-900">{dateTime(receipt.dispatchedAt)}</dd>
            </dl>
          </div>

          {receipt.status !== 'IN_TRANSIT' ? (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
              <span className={`rounded-full px-3 py-1 text-[13px] font-bold ${DELIVERY_TONE[receipt.status]}`}>
                {receipt.statusLabel}
              </span>
              <p className="mt-3 text-[14px] text-slate-700">
                {done ? '¡Listo! Registramos la recepción. ' : ''}
                Registrada el {dateTime(receipt.receivedAt)}
                {receipt.receivedByName ? ` por ${receipt.receivedByName}` : ''}.
              </p>
              <ul className="mt-2 space-y-1 text-[14px] text-slate-700">
                {receipt.items.map((item) => (
                  <li key={item.lineKey}>
                    {item.product}: {qty(item.received)} de {qty(item.dispatched)} {item.unit ?? ''} conforme
                    {item.rejected ? `, ${qty(item.rejected)} rechazados` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
              <p className="mb-3 text-[15px] font-bold text-slate-950">¿Cómo llegó la mercadería?</p>
              <ReceiptForm
                items={receipt.items.map((item) => ({
                  lineKey: item.lineKey,
                  product: item.product,
                  unit: item.unit,
                  dispatched: item.dispatched,
                }))}
                onSubmit={(payload) => void submit(payload)}
                requireIdentity
                submitting={submitting}
              />
              {error ? <p className="mt-3 text-[13px] text-rose-600">{error}</p> : null}
            </div>
          )}
          <p className="mt-4 text-[12px] text-slate-500">
            Se registran tu nombre, DNI, la fecha y la hora. No hace falta usuario ni instalar nada.
          </p>
        </>
      )}
    </main>
  );
}
