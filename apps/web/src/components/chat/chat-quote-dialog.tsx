'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  atarApi,
  type ChatQuoteDraftRecord,
  type ChatQuoteResult,
  type CreateChatQuotePayload,
  type FeeRatesRecord,
} from '@/lib/atar-api';

type EditableLine = {
  key: number;
  product: string;
  category: string;
  quantity: string;
  unit: string;
  specifications: string;
  unitPrice: string;
};

let nextKey = 1;
const emptyLine = (): EditableLine => ({
  key: nextKey++,
  product: '',
  category: '',
  quantity: '',
  unit: '',
  specifications: '',
  unitPrice: '',
});

/** "1.234,5" o "1234.5" → 1234.5 */
function parseNumber(value: string) {
  const normalized = value.trim().replace(/\s/g, '');
  if (!normalized) return NaN;
  const decimal = normalized.includes(',') ? normalized.replace(/\./g, '').replace(',', '.') : normalized;
  return Number(decimal);
}

function money(value: number, currency: string) {
  return `${currency} ${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Cotizar desde el chat: ATARIA lee la conversación y propone los renglones;
 * el vendedor los revisa, pone los precios (netos) y envía la cotización al
 * cliente. El cliente la ve con las comisiones incluidas.
 */
export default function ChatQuoteDialog({
  conversationId,
  token,
  onClose,
  onSent,
}: {
  conversationId: string;
  token: string;
  onClose: () => void;
  onSent: (result: ChatQuoteResult) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ChatQuoteDraftRecord | null>(null);
  const [lines, setLines] = useState<EditableLine[]>([]);
  const [currency, setCurrency] = useState<'ARS' | 'USD'>('ARS');
  const [rates, setRates] = useState<FeeRatesRecord | null>(null);
  const [leadTimeDays, setLeadTimeDays] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [comment, setComment] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    atarApi
      .chatQuoteDraft(conversationId, token)
      .then((result) => {
        if (cancelled) return;
        setDraft(result);
        setLines(
          result.lines.length
            ? result.lines.map((line) => ({
                key: nextKey++,
                product: line.product,
                category: line.category,
                quantity: line.quantity != null ? String(line.quantity) : '',
                unit: line.unit,
                specifications: line.specifications,
                unitPrice: '',
              }))
            : [emptyLine()],
        );
        setDeliveryLocation(result.deliveryLocation ?? '');
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error && err.message ? err.message : 'ATARIA no pudo leer la conversación.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, token]);

  // Comisiones vigentes, para mostrar el precio que va a ver el cliente.
  useEffect(() => {
    let cancelled = false;
    atarApi
      .getFeeRates({ currency }, token)
      .then((value) => {
        if (!cancelled) setRates(value);
      })
      .catch(() => {
        if (!cancelled) setRates(null);
      });
    return () => {
      cancelled = true;
    };
  }, [currency, token]);

  const factor = rates ? 1 + (rates.platformPercent + rates.sellerPercent) / 100 : 1;
  const totals = useMemo(() => {
    let net = 0;
    for (const line of lines) {
      const quantity = parseNumber(line.quantity);
      const price = parseNumber(line.unitPrice);
      if (Number.isFinite(quantity) && Number.isFinite(price)) net += quantity * price;
    }
    return { net, gross: net * factor };
  }, [factor, lines]);

  function update(key: number, field: keyof EditableLine, value: string) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, [field]: value } : line)));
  }

  async function submit() {
    setError(null);
    const payloadLines: CreateChatQuotePayload['lines'] = [];
    for (const [index, line] of lines.entries()) {
      const label = `Producto ${index + 1}`;
      if (line.product.trim().length < 2) return setError(`${label}: escribí qué producto es.`);
      const quantity = parseNumber(line.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) {
        return setError(`${label}: la cantidad tiene que ser un número entero mayor a cero (podés cambiar la unidad, por ejemplo a kg).`);
      }
      const price = parseNumber(line.unitPrice);
      if (!Number.isFinite(price) || price < 0) return setError(`${label}: poné el precio unitario.`);
      payloadLines.push({
        product: line.product.trim(),
        category: line.category.trim() || undefined,
        quantity,
        unit: line.unit.trim() || undefined,
        specifications: line.specifications.trim() || undefined,
        unitPrice: price,
      });
    }
    if (payloadLines.length === 0) return setError('Agregá al menos un producto.');
    const lead = leadTimeDays.trim() ? parseNumber(leadTimeDays) : undefined;
    if (lead !== undefined && (!Number.isInteger(lead) || lead < 0)) return setError('El plazo de entrega tiene que ser una cantidad de días.');

    setSending(true);
    try {
      const result = await atarApi.createChatQuote(
        conversationId,
        {
          lines: payloadLines,
          currency,
          leadTimeDays: lead,
          paymentTerms: paymentTerms.trim() || undefined,
          validUntil: validUntil ? new Date(`${validUntil}T23:59:59`).toISOString() : undefined,
          technicalComment: comment.trim() || undefined,
          deliveryLocation: deliveryLocation.trim() || undefined,
        },
        token,
      );
      onSent(result);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'No pudimos enviar la cotización.');
      setSending(false);
    }
  }

  const input =
    'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-950 outline-none transition focus:border-indigo-500';

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Cotizar con ATARIA">
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[24px] bg-white shadow-[0_30px_80px_rgba(2,6,23,0.35)] sm:rounded-[24px]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-indigo-600">ATARIA · Cotizar desde el chat</p>
            <h2 className="mt-1 text-lg font-bold text-slate-950">
              {draft ? `Cotización para ${draft.buyerCompanyName}` : 'Armando la cotización'}
            </h2>
          </div>
          <button aria-label="Cerrar" className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} type="button">
            <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
              <p className="text-sm font-semibold text-slate-700">ATARIA está leyendo la conversación…</p>
              <p className="text-xs text-slate-500">Detecta qué pidió el cliente para armar los renglones.</p>
            </div>
          ) : loadError ? (
            <div className="py-8 text-center">
              <p className="text-sm font-semibold text-slate-800">{loadError}</p>
              <button className="mt-4 h-10 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white" onClick={onClose} type="button">
                Volver al chat
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {draft ? (
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-3.5 text-sm text-slate-700">
                  <p>{draft.summary}</p>
                  {draft.missing.length ? (
                    <div className="mt-2.5">
                      <p className="text-xs font-semibold text-slate-600">Conviene confirmar con el cliente:</p>
                      <ul className="mt-1 flex flex-wrap gap-1.5">
                        {draft.missing.map((item) => (
                          <li className="rounded-full bg-white px-2.5 py-1 text-xs text-amber-800 ring-1 ring-amber-200" key={item}>
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {draft.conditions ? <p className="mt-2 text-xs text-slate-600">Condiciones que pidió: {draft.conditions}</p> : null}
                  {draft.nothingRequested ? (
                    <p className="mt-2 text-xs font-semibold text-slate-600">Podés cargar los productos a mano.</p>
                  ) : null}
                </div>
              ) : null}

              <div className="space-y-3">
                {lines.map((line, index) => (
                  <div className="rounded-2xl border border-slate-200 p-3.5" key={line.key}>
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500">Producto {index + 1}</p>
                      {lines.length > 1 ? (
                        <button
                          className="text-xs font-semibold text-slate-400 hover:text-rose-600"
                          onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                          type="button"
                        >
                          Quitar
                        </button>
                      ) : null}
                    </div>
                    <input
                      aria-label={`Producto ${index + 1}`}
                      className={`${input} mt-2`}
                      onChange={(e) => update(line.key, 'product', e.target.value)}
                      placeholder="Ej.: Bolsa de rafia 50 x 80 cm"
                      value={line.product}
                    />
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1.3fr]">
                      <label className="text-[11px] font-semibold text-slate-600">
                        Cantidad
                        <input className={`${input} mt-1`} inputMode="numeric" onChange={(e) => update(line.key, 'quantity', e.target.value)} value={line.quantity} />
                      </label>
                      <label className="text-[11px] font-semibold text-slate-600">
                        Unidad
                        <input className={`${input} mt-1`} onChange={(e) => update(line.key, 'unit', e.target.value)} placeholder="unidades, kg, m…" value={line.unit} />
                      </label>
                      <label className="col-span-2 text-[11px] font-semibold text-slate-600 sm:col-span-1">
                        Tu precio unitario ({currency})
                        <input className={`${input} mt-1`} inputMode="decimal" onChange={(e) => update(line.key, 'unitPrice', e.target.value)} placeholder="Neto, sin comisiones" value={line.unitPrice} />
                      </label>
                    </div>
                    <textarea
                      aria-label={`Especificaciones del producto ${index + 1}`}
                      className="mt-2 min-h-[64px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500"
                      onChange={(e) => update(line.key, 'specifications', e.target.value)}
                      placeholder="Especificaciones (medidas, gramaje, color, impresión…)"
                      value={line.specifications}
                    />
                  </div>
                ))}
                <button
                  className="h-10 w-full rounded-xl border border-dashed border-slate-300 text-sm font-semibold text-slate-600 hover:border-indigo-400 hover:text-indigo-600"
                  onClick={() => setLines((current) => [...current, emptyLine()])}
                  type="button"
                >
                  + Agregar producto
                </button>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-[11px] font-semibold text-slate-600">
                  Moneda
                  <select className={`${input} mt-1`} onChange={(e) => setCurrency(e.target.value as 'ARS' | 'USD')} value={currency}>
                    <option value="ARS">Pesos (ARS)</option>
                    <option value="USD">Dólares (USD)</option>
                  </select>
                </label>
                <label className="text-[11px] font-semibold text-slate-600">
                  Plazo de entrega (días)
                  <input className={`${input} mt-1`} inputMode="numeric" onChange={(e) => setLeadTimeDays(e.target.value)} value={leadTimeDays} />
                </label>
                <label className="text-[11px] font-semibold text-slate-600">
                  Forma de pago
                  <input className={`${input} mt-1`} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="Ej.: 50% anticipo, saldo contra entrega" value={paymentTerms} />
                </label>
                <label className="text-[11px] font-semibold text-slate-600">
                  Válida hasta
                  <input className={`${input} mt-1`} onChange={(e) => setValidUntil(e.target.value)} type="date" value={validUntil} />
                </label>
                <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">
                  Entrega en
                  <input className={`${input} mt-1`} onChange={(e) => setDeliveryLocation(e.target.value)} placeholder="Localidad, provincia" value={deliveryLocation} />
                </label>
                <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">
                  Comentarios para el cliente
                  <textarea
                    className="mt-1 min-h-[64px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500"
                    onChange={(e) => setComment(e.target.value)}
                    value={comment}
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {!loading && !loadError ? (
          <div className="border-t border-slate-200 px-5 py-3.5">
            {error ? <p className="mb-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p> : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                <p>
                  Tu total: <strong className="text-slate-900">{money(totals.net, currency)}</strong>
                </p>
                {rates && factor > 1 ? (
                  <p>
                    El cliente ve: <strong className="text-slate-900">{money(totals.gross, currency)}</strong>{' '}
                    <span className="text-slate-400">(con comisiones)</span>
                  </p>
                ) : null}
              </div>
              <div className="flex gap-2">
                <button className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700" onClick={onClose} type="button">
                  Cancelar
                </button>
                <button
                  className="h-10 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
                  disabled={sending}
                  onClick={() => void submit()}
                  type="button"
                >
                  {sending ? 'Enviando…' : 'Enviar cotización'}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
