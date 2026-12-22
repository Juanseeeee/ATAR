'use client';

import { type FormEvent, useState } from 'react';
import type { OperationFilePayload, OperationLineRecord } from '@/lib/atar-api';
import { OPERATION_FILE_ACCEPT, parseAmount, qty, readOperationFile } from './operation-utils';

/**
 * "Informar despacho": cuánto sale de cada producto en esta entrega (por
 * defecto, todo el saldo), el número de remito y el remito adjunto.
 */
export function DispatchForm({
  lines,
  submitting,
  onSubmit,
  onCancel,
}: {
  lines: OperationLineRecord[];
  submitting: boolean;
  onSubmit: (payload: {
    items: Array<{ lineKey: string; quantity: number }>;
    remitoNumber?: string;
    notes?: string;
    remito?: OperationFilePayload;
  }) => void;
  onCancel: () => void;
}) {
  const open = lines.filter((line) => (line.toDispatch ?? 1) > 0);
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(open.map((line) => [line.key, line.toDispatch === null ? '' : String(line.toDispatch).replace('.', ',')])),
  );
  const [remitoNumber, setRemitoNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const items = open
      .map((line) => ({ lineKey: line.key, quantity: parseAmount(quantities[line.key] ?? '') ?? 0 }))
      .filter((item) => item.quantity > 0);
    if (items.length === 0) {
      setError('Indicá cuánto despachás de al menos un producto.');
      return;
    }
    let remito;
    try {
      remito = file ? await readOperationFile(file) : undefined;
    } catch (fileError) {
      setError(fileError instanceof Error ? fileError.message : 'No se pudo leer el archivo.');
      return;
    }
    onSubmit({ items, remitoNumber: remitoNumber.trim() || undefined, notes: notes.trim() || undefined, remito });
  }

  const input =
    'mt-1 w-full rounded-[10px] border border-slate-300 px-3 py-2 text-[14px] text-slate-900 outline-none focus:border-[#1f5bff]';

  return (
    <form className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4" onSubmit={(event) => void handleSubmit(event)}>
      <p className="text-[14px] font-bold text-slate-950">Informar despacho</p>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-slate-50 text-[12px] text-slate-500">
            <tr>
              <th className="px-3 py-2 font-semibold">Producto</th>
              <th className="px-3 py-2 text-right font-semibold">Saldo</th>
              <th className="px-3 py-2 text-right font-semibold">Despacho ahora</th>
            </tr>
          </thead>
          <tbody>
            {open.map((line) => (
              <tr key={line.key} className="border-t border-slate-100">
                <td className="px-3 py-2 text-slate-900">{line.product}</td>
                <td className="px-3 py-2 text-right text-slate-600">
                  {qty(line.toDispatch)} {line.unit ?? ''}
                </td>
                <td className="px-3 py-2 text-right">
                  <input
                    aria-label={`Cantidad de ${line.product}`}
                    className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-right"
                    inputMode="decimal"
                    onChange={(event) => setQuantities((current) => ({ ...current, [line.key]: event.target.value }))}
                    value={quantities[line.key] ?? ''}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[12px] font-semibold text-slate-600">
          Número de remito
          <input className={input} onChange={(event) => setRemitoNumber(event.target.value)} value={remitoNumber} />
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          Remito (PDF o foto, opcional)
          <input
            accept={OPERATION_FILE_ACCEPT}
            className="mt-2 block w-full text-[13px] text-slate-700"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            type="file"
          />
        </label>
      </div>
      <label className="block text-[12px] font-semibold text-slate-600">
        Observaciones (transporte, horario, opcional)
        <input className={input} onChange={(event) => setNotes(event.target.value)} value={notes} />
      </label>
      <p className="text-[12px] text-slate-500">
        Al informarlo se genera la constancia con el QR de recepción para mandar junto con el remito.
      </p>
      {error ? <p className="text-[13px] text-rose-600">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button
          className="inline-flex h-11 items-center justify-center rounded-xl bg-indigo-600 px-5 text-[14px] font-bold text-white hover:bg-indigo-500 disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? 'Informando…' : 'Informar despacho'}
        </button>
        <button
          className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-[14px] font-semibold text-slate-700"
          onClick={onCancel}
          type="button"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
