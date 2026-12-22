'use client';

import { type FormEvent, useState } from 'react';
import {
  atarApi,
  type InvoiceDraftRecord,
  type OperationLineRecord,
  type RegisterInvoicePayload,
} from '@/lib/atar-api';
import { OPERATION_FILE_ACCEPT, parseAmount, readOperationFile } from './operation-utils';

type Kind = 'INVOICE' | 'CREDIT_NOTE';

type ItemDraft = { lineKey: string; description: string; quantity: string; unitPrice: string };

const num = parseAmount;
const text = (value: number | null | undefined) => (typeof value === 'number' ? String(value).replace('.', ',') : '');

/**
 * Registrar factura o nota de credito: el proveedor sube el PDF o la foto,
 * ATARIA lee los datos (CUIT, numero, CAE, renglones, importes) y el
 * proveedor los revisa antes de guardar. Tambien se puede cargar a mano.
 */
export function InvoiceForm({
  requestId,
  token,
  kind,
  lines,
  currency,
  submitting,
  onSubmit,
  onCancel,
}: {
  requestId: string;
  token: string;
  kind: Kind;
  lines: OperationLineRecord[];
  currency: string;
  submitting: boolean;
  onSubmit: (payload: RegisterInvoicePayload) => void;
  onCancel: () => void;
}) {
  const [reading, setReading] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [documentId, setDocumentId] = useState<string | undefined>();
  const [step, setStep] = useState<'upload' | 'review'>('upload');
  const [form, setForm] = useState({
    kind,
    number: '',
    issueDate: '',
    cae: '',
    supplierTaxId: '',
    buyerTaxId: '',
    currency,
    netAmount: '',
    taxAmount: '',
    totalAmount: '',
    referencesOrder: false,
  });
  const [items, setItems] = useState<ItemDraft[]>([]);

  function applyDraft(draft: InvoiceDraftRecord) {
    setForm({
      kind: draft.kind,
      number: draft.number ?? '',
      issueDate: draft.issueDate ?? '',
      cae: draft.cae ?? '',
      supplierTaxId: draft.supplierTaxId ?? '',
      buyerTaxId: draft.buyerTaxId ?? '',
      currency: draft.currency || currency,
      netAmount: text(draft.netAmount),
      taxAmount: text(draft.taxAmount),
      totalAmount: text(draft.totalAmount),
      referencesOrder: draft.referencesOrder,
    });
    setItems(
      draft.items.map((item) => ({
        lineKey: item.lineKey ?? '',
        description: item.description,
        quantity: text(item.quantity),
        unitPrice: text(item.unitPrice),
      })),
    );
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setWarning(null);
    setReading(true);
    try {
      const payload = await readOperationFile(file);
      const result = await atarApi.readInvoice(requestId, kind, payload, token);
      setDocumentId(result.documentId);
      setWarning(result.warning);
      applyDraft(result.draft);
      setStep('review');
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : 'No se pudo leer el comprobante.');
    } finally {
      setReading(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const netAmount = num(form.netAmount);
    if (!form.number.trim() || netAmount === undefined || netAmount <= 0) {
      setError('Completá el número del comprobante y el importe neto (sin IVA).');
      return;
    }
    onSubmit({
      kind: form.kind,
      number: form.number.trim(),
      issueDate: form.issueDate || undefined,
      cae: form.cae.trim() || undefined,
      supplierTaxId: form.supplierTaxId.trim() || undefined,
      buyerTaxId: form.buyerTaxId.trim() || undefined,
      currency: form.currency,
      netAmount,
      taxAmount: num(form.taxAmount),
      totalAmount: num(form.totalAmount),
      referencesOrder: form.referencesOrder,
      documentId,
      items: items
        .filter((item) => item.description.trim())
        .map((item) => ({
          lineKey: item.lineKey || null,
          description: item.description.trim(),
          quantity: num(item.quantity) ?? null,
          unitPrice: num(item.unitPrice) ?? null,
        })),
    });
  }

  const label = kind === 'CREDIT_NOTE' ? 'nota de crédito' : 'factura';
  const input =
    'mt-1 w-full rounded-[10px] border border-slate-300 px-3 py-2 text-[14px] text-slate-900 outline-none focus:border-[#1f5bff]';

  if (step === 'upload') {
    return (
      <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
        <p className="text-[14px] font-bold text-slate-950">Registrar {label}</p>
        <p className="text-[13px] text-slate-600">
          Subí el PDF o una foto: ATARIA lee el número, CUIT, CAE, renglones e importes y vos los revisás antes de
          guardar.
        </p>
        <input
          accept={OPERATION_FILE_ACCEPT}
          className="block w-full text-[13px] text-slate-700"
          disabled={reading}
          onChange={(event) => void handleFile(event.target.files?.[0])}
          type="file"
        />
        {reading ? <p className="text-[13px] text-indigo-700">Leyendo el comprobante…</p> : null}
        {error ? <p className="text-[13px] text-rose-600">{error}</p> : null}
        <div className="flex flex-wrap gap-3">
          <button className="text-[13px] font-semibold text-indigo-600" onClick={() => setStep('review')} type="button">
            Cargar a mano
          </button>
          <button className="text-[13px] font-semibold text-slate-500" onClick={onCancel} type="button">
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4" onSubmit={handleSubmit}>
      <p className="text-[14px] font-bold text-slate-950">Revisá los datos de la {label}</p>
      {warning ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800">{warning}</p> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-[12px] font-semibold text-slate-600">
          Número
          <input className={input} onChange={(event) => setForm({ ...form, number: event.target.value })} value={form.number} />
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          Fecha
          <input
            className={input}
            onChange={(event) => setForm({ ...form, issueDate: event.target.value })}
            type="date"
            value={form.issueDate}
          />
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          CAE
          <input className={input} onChange={(event) => setForm({ ...form, cae: event.target.value })} value={form.cae} />
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          CUIT emisor
          <input
            className={input}
            onChange={(event) => setForm({ ...form, supplierTaxId: event.target.value })}
            value={form.supplierTaxId}
          />
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          CUIT cliente
          <input
            className={input}
            onChange={(event) => setForm({ ...form, buyerTaxId: event.target.value })}
            value={form.buyerTaxId}
          />
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          Moneda
          <select className={input} onChange={(event) => setForm({ ...form, currency: event.target.value })} value={form.currency}>
            <option value="ARS">ARS</option>
            <option value="USD">USD</option>
          </select>
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          Neto (sin IVA)
          <input
            className={input}
            inputMode="decimal"
            onChange={(event) => setForm({ ...form, netAmount: event.target.value })}
            value={form.netAmount}
          />
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          IVA
          <input
            className={input}
            inputMode="decimal"
            onChange={(event) => setForm({ ...form, taxAmount: event.target.value })}
            value={form.taxAmount}
          />
        </label>
        <label className="block text-[12px] font-semibold text-slate-600">
          Total
          <input
            className={input}
            inputMode="decimal"
            onChange={(event) => setForm({ ...form, totalAmount: event.target.value })}
            value={form.totalAmount}
          />
        </label>
      </div>

      <div>
        <p className="text-[12px] font-semibold text-slate-600">Renglones (para cruzar cantidades con la orden)</p>
        <div className="mt-2 space-y-2">
          {items.map((item, index) => (
            <div key={index} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-2 sm:grid-cols-[1fr_1fr_90px_110px_32px]">
              <input
                aria-label="Descripción"
                className="rounded-md border border-slate-300 px-2 py-1 text-[13px]"
                onChange={(event) =>
                  setItems((current) => current.map((entry, i) => (i === index ? { ...entry, description: event.target.value } : entry)))
                }
                value={item.description}
              />
              <select
                aria-label="Producto de la orden"
                className="rounded-md border border-slate-300 px-2 py-1 text-[13px]"
                onChange={(event) =>
                  setItems((current) => current.map((entry, i) => (i === index ? { ...entry, lineKey: event.target.value } : entry)))
                }
                value={item.lineKey}
              >
                <option value="">No es de la orden</option>
                {lines.map((line) => (
                  <option key={line.key} value={line.key}>
                    {line.product}
                  </option>
                ))}
              </select>
              <input
                aria-label="Cantidad"
                className="rounded-md border border-slate-300 px-2 py-1 text-right text-[13px]"
                inputMode="decimal"
                onChange={(event) =>
                  setItems((current) => current.map((entry, i) => (i === index ? { ...entry, quantity: event.target.value } : entry)))
                }
                placeholder="Cant."
                value={item.quantity}
              />
              <input
                aria-label="Precio unitario"
                className="rounded-md border border-slate-300 px-2 py-1 text-right text-[13px]"
                inputMode="decimal"
                onChange={(event) =>
                  setItems((current) => current.map((entry, i) => (i === index ? { ...entry, unitPrice: event.target.value } : entry)))
                }
                placeholder="P. unit."
                value={item.unitPrice}
              />
              <button
                aria-label="Quitar renglón"
                className="text-slate-400 hover:text-rose-600"
                onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                type="button"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <button
          className="mt-2 text-[13px] font-semibold text-indigo-600"
          onClick={() =>
            setItems((current) => [...current, { lineKey: lines[0]?.key ?? '', description: lines[0]?.product ?? '', quantity: '', unitPrice: '' }])
          }
          type="button"
        >
          + Agregar renglón
        </button>
      </div>

      <label className="flex items-center gap-2 text-[13px] text-slate-700">
        <input
          checked={form.referencesOrder}
          onChange={(event) => setForm({ ...form, referencesOrder: event.target.checked })}
          type="checkbox"
        />
        El comprobante incluye la referencia de la operación ATAR
      </label>

      {error ? <p className="text-[13px] text-rose-600">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button
          className="inline-flex h-11 items-center justify-center rounded-xl bg-indigo-600 px-5 text-[14px] font-bold text-white hover:bg-indigo-500 disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? 'Guardando…' : `Guardar ${label}`}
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
