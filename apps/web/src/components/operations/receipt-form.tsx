'use client';

import { type FormEvent, useState } from 'react';
import type { ConfirmReceiptPayload, ReceiptOutcome } from '@/lib/atar-api';
import { OPERATION_FILE_ACCEPT, parseAmount, qty, readOperationFile } from './operation-utils';

type ReceiptItem = { lineKey: string; product: string; unit: string | null; dispatched: number };

const OPTIONS: Array<{ value: ReceiptOutcome; label: string; tone: string }> = [
  { value: 'OK', label: '🟢 Recibí conforme', tone: 'border-emerald-400 bg-emerald-50 text-emerald-800' },
  { value: 'DIFFERENCES', label: '🟡 Recibí con diferencias', tone: 'border-amber-400 bg-amber-50 text-amber-900' },
  { value: 'REJECTED', label: '🔴 Rechacé la entrega', tone: 'border-rose-400 bg-rose-50 text-rose-800' },
];

/**
 * Recepcion de una entrega: conforme, con diferencias (cantidades por
 * producto) o rechazada, con observaciones y una foto. La usan el comprador
 * en la plataforma y quien recibe en el deposito con el QR (con nombre y DNI).
 */
export function ReceiptForm({
  items,
  requireIdentity,
  submitting,
  onSubmit,
  onCancel,
}: {
  items: ReceiptItem[];
  requireIdentity: boolean;
  submitting: boolean;
  onSubmit: (payload: ConfirmReceiptPayload) => void;
  onCancel?: () => void;
}) {
  const [outcome, setOutcome] = useState<ReceiptOutcome>('OK');
  const [quantities, setQuantities] = useState<Record<string, { received: string; rejected: string }>>(() =>
    Object.fromEntries(items.map((item) => [item.lineKey, { received: String(item.dispatched).replace('.', ','), rejected: '0' }])),
  );
  const [name, setName] = useState('');
  const [dni, setDni] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (requireIdentity && (name.trim().length < 3 || !/^\d{6,9}$/.test(dni))) {
      setError('Completá tu nombre y tu DNI (solo números).');
      return;
    }
    let payloadItems: ConfirmReceiptPayload['items'];
    if (outcome === 'DIFFERENCES') {
      payloadItems = [];
      for (const item of items) {
        const received = parseAmount(quantities[item.lineKey]?.received ?? '');
        const rejected = parseAmount(quantities[item.lineKey]?.rejected || '0');
        if (received === undefined || received < 0 || rejected === undefined || rejected < 0) {
          setError(`Revisá las cantidades de ${item.product}.`);
          return;
        }
        payloadItems.push({ lineKey: item.lineKey, received, rejected });
      }
    }
    if (outcome !== 'OK' && !notes.trim()) {
      setError('Contá brevemente qué pasó (faltantes, roturas, motivo del rechazo).');
      return;
    }
    let evidence;
    try {
      evidence = file ? await readOperationFile(file) : undefined;
    } catch (fileError) {
      setError(fileError instanceof Error ? fileError.message : 'No se pudo leer el archivo.');
      return;
    }
    onSubmit({
      outcome,
      items: payloadItems,
      receiverName: name.trim() || undefined,
      receiverDni: dni || undefined,
      notes: notes.trim() || undefined,
      evidence,
    });
  }

  const input =
    'mt-1 w-full rounded-[10px] border border-slate-300 px-3 py-2 text-[14px] text-slate-900 outline-none focus:border-[#1f5bff]';

  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
      <div className="grid gap-2 sm:grid-cols-3">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            className={`min-h-12 rounded-xl border-2 px-3 py-2 text-[14px] font-semibold transition ${
              outcome === option.value ? option.tone : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
            }`}
            onClick={() => setOutcome(option.value)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-slate-50 text-[12px] text-slate-500">
            <tr>
              <th className="px-3 py-2 font-semibold">Producto</th>
              <th className="px-3 py-2 text-right font-semibold">Informado</th>
              {outcome === 'DIFFERENCES' ? (
                <>
                  <th className="px-3 py-2 text-right font-semibold">Recibido OK</th>
                  <th className="px-3 py-2 text-right font-semibold">Rechazado</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.lineKey} className="border-t border-slate-100">
                <td className="px-3 py-2 text-slate-900">{item.product}</td>
                <td className="px-3 py-2 text-right text-slate-700">
                  {qty(item.dispatched)} {item.unit ?? ''}
                </td>
                {outcome === 'DIFFERENCES' ? (
                  <>
                    <td className="px-3 py-2 text-right">
                      <input
                        aria-label={`Recibido de ${item.product}`}
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right"
                        inputMode="decimal"
                        onChange={(event) =>
                          setQuantities((current) => ({
                            ...current,
                            [item.lineKey]: { ...current[item.lineKey], received: event.target.value },
                          }))
                        }
                        value={quantities[item.lineKey]?.received ?? ''}
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        aria-label={`Rechazado de ${item.product}`}
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right"
                        inputMode="decimal"
                        onChange={(event) =>
                          setQuantities((current) => ({
                            ...current,
                            [item.lineKey]: { ...current[item.lineKey], rejected: event.target.value },
                          }))
                        }
                        value={quantities[item.lineKey]?.rejected ?? ''}
                      />
                    </td>
                  </>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {requireIdentity ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-[12px] font-semibold text-slate-600">
            Tu nombre y apellido
            <input autoComplete="name" className={input} onChange={(event) => setName(event.target.value)} value={name} />
          </label>
          <label className="block text-[12px] font-semibold text-slate-600">
            DNI (sin puntos)
            <input
              className={input}
              inputMode="numeric"
              onChange={(event) => setDni(event.target.value.replace(/\D/g, '').slice(0, 9))}
              value={dni}
            />
          </label>
        </div>
      ) : null}

      <label className="block text-[12px] font-semibold text-slate-600">
        Observaciones {outcome === 'OK' ? '(opcional)' : ''}
        <textarea className={input} onChange={(event) => setNotes(event.target.value)} rows={2} value={notes} />
      </label>

      <label className="block text-[12px] font-semibold text-slate-600">
        Foto o remito firmado (opcional)
        <input
          accept={OPERATION_FILE_ACCEPT}
          capture="environment"
          className="mt-1 block w-full text-[13px] text-slate-700"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          type="file"
        />
      </label>

      {error ? <p className="text-[13px] text-rose-600">{error}</p> : null}

      <div className="flex flex-wrap gap-2">
        <button
          className="inline-flex h-12 flex-1 items-center justify-center rounded-xl bg-[#1f5bff] px-5 text-[15px] font-bold text-white transition hover:bg-[#1238d6] disabled:opacity-60 sm:flex-none"
          disabled={submitting}
          type="submit"
        >
          {submitting ? 'Registrando…' : 'Registrar recepción'}
        </button>
        {onCancel ? (
          <button
            className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 px-5 text-[14px] font-semibold text-slate-700"
            onClick={onCancel}
            type="button"
          >
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}
