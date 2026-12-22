'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/components/auth/auth-provider';
import ConversationPanel from '@/components/chat/conversation-panel';
import { DocumentPdfButton } from '@/components/documents/document-pdf-button';
import { IssueOrderDialog } from '@/components/orders/issue-order-dialog';
import { LoadingState } from '@/components/ui/spinner';
import { atarApi, type QuoteRecord, type QuoteStatus } from '@/lib/atar-api';
import { FALLBACK_REQUEST_CATEGORIES } from '@/lib/request-catalog-fallback';
import { formatRequestCode } from '@/lib/request-code';

/* ============================ HELPERS ============================ */

function formatCurrency(value: number | null | undefined, currency = 'ARS') {
  if (typeof value !== 'number') {
    return 'A consultar';
  }

  // Precios unitarios chicos (US$ 0,125 la bolsa) no se redondean a 0.
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.abs(value) < 10 ? 4 : Math.abs(value) < 1000 ? 2 : 0,
  }).format(value);
}

function formatDate(value: string | null | undefined) {
  if (!value) {
    return '—';
  }

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
}

function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return '—';
  }

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function daysUntil(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const days = Math.ceil((new Date(value).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  return Number.isNaN(days) ? null : days;
}

function getStatusTone(status: QuoteStatus) {
  if (status === 'AWARDED') {
    return { label: 'Adjudicada', text: 'text-emerald-600', dot: 'bg-emerald-500', helper: 'Compra asignada' };
  }

  if (status === 'REJECTED') {
    return { label: 'No seleccionada', text: 'text-rose-600', dot: 'bg-rose-500', helper: 'Cerrada' };
  }

  if (status === 'SUBMITTED') {
    return { label: 'Enviada', text: 'text-[#1847ff]', dot: 'bg-[#1847ff]', helper: 'En evaluación' };
  }

  return { label: 'Borrador', text: 'text-slate-500', dot: 'bg-slate-400', helper: 'Sin enviar' };
}

function getCategoryImage(category: string | undefined) {
  if (!category) {
    return '/rollo.png';
  }

  const normalized = category.trim().toLowerCase();
  const match = FALLBACK_REQUEST_CATEGORIES.find(
    (item) => item.label.toLowerCase() === normalized || normalized.includes(item.label.toLowerCase()),
  );

  return match?.imageSrc ?? '/rollo.png';
}

type DescriptionRow = { label: string; value: string };

function looksLikeFile(value: string) {
  return /\.(pdf|xlsx?|csv|docx?|png|jpe?g|dwg|zip|ai|cdr|step)$/i.test(value.trim());
}

function parseDescription(description: string) {
  const rows: DescriptionRow[] = [];
  const notes: string[] = [];
  const attachments: string[] = [];

  for (const rawLine of (description ?? '').split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    const separatorIndex = line.indexOf(':');
    if (separatorIndex === -1) {
      notes.push(line);
      continue;
    }

    const label = line.slice(0, separatorIndex).trim();
    const value = line.slice(separatorIndex + 1).trim();
    if (!value) {
      continue;
    }

    const normalizedLabel = label.toLowerCase();
    const files = value
      .split(',')
      .map((item) => item.trim())
      .filter(looksLikeFile);

    if (files.length > 0 || normalizedLabel.includes('adjunt') || normalizedLabel.includes('archivo')) {
      attachments.push(...(files.length > 0 ? files : [value]));
      continue;
    }

    if (normalizedLabel.includes('observacion') || normalizedLabel === 'detalle') {
      notes.push(value);
      continue;
    }

    rows.push({ label, value });
  }

  return { rows, notes, attachments };
}

/* ============================ ICONOS ============================ */

type IconName =
  | 'arrow-left'
  | 'users'
  | 'money'
  | 'truck'
  | 'doc'
  | 'calendar'
  | 'check'
  | 'file'
  | 'info'
  | 'arrow-right';

function Icon({ name, className = 'h-4 w-4' }: { name: IconName; className?: string }) {
  const common = {
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.8,
  };

  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
      {name === 'arrow-left' ? <path d="M19 12H5M11 18l-6-6 6-6" {...common} /> : null}
      {name === 'arrow-right' ? <path d="M5 12h14M13 6l6 6-6 6" {...common} /> : null}
      {name === 'users' ? (
        <>
          <circle cx="9" cy="8" r="3.5" {...common} />
          <path d="M3 20c0-3.2 2.7-5.5 6-5.5s6 2.3 6 5.5" {...common} />
          <path d="M16 5.5a3.5 3.5 0 010 6.5M18 20c0-2.4-.9-4.2-2.4-5.3" {...common} />
        </>
      ) : null}
      {name === 'money' ? (
        <>
          <circle cx="12" cy="12" r="9" {...common} />
          <path d="M14.5 9.2c-.5-.8-1.5-1.2-2.6-1.2-1.5 0-2.4.7-2.4 1.8 0 2.6 5.2 1.3 5.2 4 0 1.2-1 2-2.7 2-1.2 0-2.2-.4-2.8-1.3M12 6.5v11" {...common} />
        </>
      ) : null}
      {name === 'truck' ? (
        <>
          <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" {...common} />
          <circle cx="7" cy="18" r="1.6" {...common} />
          <circle cx="17" cy="18" r="1.6" {...common} />
        </>
      ) : null}
      {name === 'doc' || name === 'file' ? (
        <>
          <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" {...common} />
          <path d="M14 3v5h5" {...common} />
        </>
      ) : null}
      {name === 'calendar' ? (
        <>
          <rect height="16" rx="2" width="18" x="3" y="5" {...common} />
          <path d="M3 10h18M8 3v4M16 3v4" {...common} />
        </>
      ) : null}
      {name === 'check' ? <path d="M20 6L9 17l-5-5" {...common} /> : null}
      {name === 'info' ? (
        <>
          <circle cx="12" cy="12" r="9" {...common} />
          <path d="M12 11v5" {...common} />
          <circle cx="12" cy="8" fill="currentColor" r="1" stroke="none" />
        </>
      ) : null}
    </svg>
  );
}

/* ============================ PAGINA ============================ */

export default function BuyerQuoteDetailPage() {
  const params = useParams<{ id: string }>();
  const { session } = useAuth();
  const quoteId = typeof params.id === 'string' ? params.id : '';

  const [quote, setQuote] = useState<QuoteRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [awarding, setAwarding] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadQuote() {
      if (!session?.accessToken || !quoteId) {
        return;
      }

      try {
        setLoading(true);
        setError(null);
        const detail = await atarApi.getQuoteDetail(quoteId, session.accessToken);
        if (!cancelled) {
          setQuote(detail);
        }
      } catch (detailError) {
        if (!cancelled) {
          setError(detailError instanceof Error ? detailError.message : 'No se pudo cargar la cotización.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadQuote();

    return () => {
      cancelled = true;
    };
  }, [quoteId, session?.accessToken]);

  const request = quote?.request ?? null;
  const parsed = useMemo(() => parseDescription(request?.description ?? ''), [request?.description]);
  const statusTone = getStatusTone(quote?.status ?? 'DRAFT');
  const productName = request?.productName || request?.title || 'Cotización';
  const dueInDays = daysUntil(request?.dueDate);
  const canAward = Boolean(
    quote && request && quote.status === 'SUBMITTED' && !request.awardedQuoteId && request.status !== 'CANCELLED',
  );

  async function handleAward() {
    if (!session?.accessToken || !quote || !request) {
      return;
    }

    const supplierName = quote.supplierCompany?.name ?? 'este proveedor';
    const confirmed = window.confirm(
      `Vas a asignarle la compra a ${supplierName} por ${formatCurrency(quote.amount, quote.currency)}.\n\nLas demás cotizaciones de la solicitud quedarán rechazadas.`,
    );

    if (!confirmed) {
      return;
    }

    try {
      setAwarding(true);
      setError(null);
      setMessage(null);
      await atarApi.awardQuote(request.id, { quoteId: quote.id }, session.accessToken);
      const detail = await atarApi.getQuoteDetail(quote.id, session.accessToken);
      setQuote(detail);
      // Seguido de la asignación: emitir la orden de compra para poder seguir.
      setIssueOpen(true);
    } catch (awardError) {
      setError(awardError instanceof Error ? awardError.message : 'No se pudo asignar la compra.');
    } finally {
      setAwarding(false);
    }
  }

  const timeline = useMemo(() => {
    if (!quote || !request) {
      return [] as { label: string; date: string | null; done: boolean; current: boolean }[];
    }

    const negotiating = ['NEGOTIATING', 'AWARDED', 'ORDER_ISSUED'].includes(request.status);
    const accepted = quote.status === 'AWARDED';

    return [
      { label: 'Solicitud enviada', date: request.createdAt, done: true, current: false },
      { label: 'Enviada al proveedor', date: request.createdAt, done: true, current: false },
      { label: 'Propuesta recibida', date: quote.createdAt, done: true, current: !negotiating && !accepted },
      {
        label: 'En negociación',
        date: negotiating ? quote.updatedAt : null,
        done: negotiating,
        current: negotiating && !accepted,
      },
      { label: 'Aceptada', date: accepted ? quote.updatedAt : null, done: accepted, current: accepted },
    ];
  }, [quote, request]);

  return (
    <div className="w-full">
      <div className="min-w-0 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <Link
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#1847ff] transition hover:text-[#0f3ff5]"
            href="/dashboard/comprador/cotizaciones"
          >
            <Icon name="arrow-left" />
            Volver a cotizaciones
          </Link>
        </div>

        {error ? (
          <div className="rounded-[12px] border border-rose-200 bg-rose-100 px-5 py-4 text-sm text-rose-700">{error}</div>
        ) : null}

        {message ? (
          <div className="rounded-[12px] border border-emerald-200 bg-emerald-100 px-5 py-4 text-sm text-emerald-700">
            {message}
          </div>
        ) : null}

        {loading ? (
          <div className="rounded-[12px] border border-slate-300 bg-white px-6 py-16">
            <LoadingState label="Cargando detalle de cotización..." />
          </div>
        ) : !quote ? (
          <div className="rounded-[12px] border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-sm text-slate-500">
            No encontramos esta cotización o ya no está disponible.
          </div>
        ) : (
          <>
            {/* ---------- Encabezado ---------- */}
            <section data-tour="quote-header" className="flex flex-wrap items-center gap-4 rounded-[12px] border border-slate-300 bg-white p-4 lg:p-5">
              <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-300 bg-slate-100">
                <Image alt="" className="object-cover" fill sizes="64px" src={getCategoryImage(request?.category)} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#1847ff]">Detalle de cotización</p>
                <h1 className="mt-1 break-words text-[22px] font-bold leading-tight tracking-[-0.03em] text-slate-950 sm:text-[24px] lg:text-[30px]">{productName}</h1>
                <p className="mt-1 text-[13px] text-slate-600">
                  {request ? formatRequestCode(request.id) : '—'} · Creada el {formatDateTime(request?.createdAt)}
                </p>
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <DocumentPdfButton id={quote.id} kind="quote" />
                {quote.status === 'AWARDED' && request ? <DocumentPdfButton id={request.id} kind="order" /> : null}
              </div>
            </section>

            {/* ---------- Métricas ---------- */}
            <section data-tour="quote-metrics" className="grid gap-3 rounded-[12px] border border-slate-300 bg-white p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              <MetricCard icon="users" label="Proveedor">
                <p className="break-words text-[17px] font-bold text-slate-950">{quote.supplierCompany?.name ?? 'Proveedor'}</p>
                {quote.supplierCompany?.city ? (
                  <p className="mt-1.5 text-[11px] text-slate-600">
                    {[quote.supplierCompany.city, quote.supplierCompany.country].filter(Boolean).join(', ')}
                  </p>
                ) : null}
              </MetricCard>

              <MetricCard icon="money" label="Monto total">
                <p className="text-[20px] font-bold tracking-[-0.02em] text-slate-950">
                  {formatCurrency(quote.amount, quote.currency)}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">{quote.currency}</p>
              </MetricCard>

              <MetricCard icon="truck" label="Plazo de entrega">
                <p className="text-[20px] font-bold tracking-[-0.02em] text-slate-950">
                  {typeof quote.leadTimeDays === 'number' ? `${quote.leadTimeDays} días` : 'A convenir'}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">Desde la confirmación</p>
              </MetricCard>

              <MetricCard icon="doc" label="Estado">
                <p className={`flex items-center gap-2 text-[18px] font-bold ${statusTone.text}`}>
                  {statusTone.label}
                  <span className={`h-2 w-2 rounded-full ${statusTone.dot}`} />
                </p>
                <p className="mt-1 text-[11px] text-slate-600">{statusTone.helper}</p>
              </MetricCard>

              {quote.validUntil ? (
                <MetricCard icon="calendar" label="Oferta válida hasta">
                  <p className="text-[18px] font-bold text-slate-950">{formatDate(quote.validUntil)}</p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {new Date(quote.validUntil).getTime() >= Date.now() ? 'Vigente' : 'Vencida'}
                  </p>
                </MetricCard>
              ) : null}

              {typeof quote.minimumOrder === 'number' ? (
                <MetricCard icon="doc" label="Pedido mínimo">
                  <p className="text-[18px] font-bold text-slate-950">
                    {new Intl.NumberFormat('es-AR').format(quote.minimumOrder)}
                  </p>
                </MetricCard>
              ) : null}

              <MetricCard highlight icon="calendar" label="Cierre de la solicitud">
                <p className="text-[18px] font-bold text-slate-950">{formatDate(request?.dueDate)}</p>
                <p className="mt-1 text-[11px] text-slate-600">
                  {typeof dueInDays === 'number'
                    ? dueInDays >= 0
                      ? `Quedan ${dueInDays} días`
                      : 'Plazo vencido'
                    : 'Sin fecha límite'}
                </p>
              </MetricCard>
            </section>

            {/* ---------- Propuesta + chat ---------- */}
            <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_440px]">
              <section className="min-w-0 rounded-[12px] border border-slate-300 bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[17px] font-bold tracking-[-0.02em] text-slate-950">Propuesta del proveedor</h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-600">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Cotización en línea
                  </span>
                </div>

                <dl className="mt-4 overflow-hidden rounded-xl border border-slate-300">
                  <SpecRow index={0} label="Producto">
                    {request?.productName || request?.title || '—'}
                  </SpecRow>
                  {parsed.rows.map((row, index) => (
                    <SpecRow index={index + 1} key={`${row.label}-${index}`} label={row.label}>
                      {row.value}
                    </SpecRow>
                  ))}
                  <SpecRow index={parsed.rows.length + 1} label="Condiciones de pago">
                    {quote.paymentTerms || 'A convenir'}
                  </SpecRow>
                </dl>

                {quote.items && quote.items.length > 0 && (request?.items?.length ?? 0) > 1 ? (
                  <div className="mt-4 overflow-hidden rounded-xl border border-slate-300">
                    <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
                      <p className="text-[11px] font-semibold text-slate-500">Precio por producto</p>
                    </div>
                    <ul className="divide-y divide-slate-200">
                      {quote.items.map((line) => {
                        const reqItem = request?.items?.find((item) => item.id === line.requestItemId);
                        const qty = reqItem?.quantity ?? null;
                        const unavailable = line.availability === 'UNAVAILABLE';
                        const alternative = line.availability === 'ALTERNATIVE';
                        const subtotal =
                          !unavailable && qty != null && line.unitPrice != null ? line.unitPrice * qty : null;
                        return (
                          <li key={line.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-[13px] even:bg-[#eef1f7] sm:px-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="min-w-0 break-words font-semibold text-slate-900">{reqItem?.productName ?? 'Producto'}</p>
                                {unavailable ? (
                                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                                    No disponible
                                  </span>
                                ) : alternative ? (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-600">
                                    Alternativa
                                  </span>
                                ) : null}
                              </div>
                              {!unavailable && line.unitPrice != null ? (
                                <p className="text-[11px] text-slate-600">
                                  {qty
                                    ? `${qty} ${reqItem?.unit ?? 'u.'} × ${formatCurrency(line.unitPrice, quote.currency)}`
                                    : `${formatCurrency(line.unitPrice, quote.currency)}/u`}
                                </p>
                              ) : null}
                              {line.note ? (
                                <p className="mt-0.5 text-[11px] leading-5 text-slate-500">{line.note}</p>
                              ) : null}
                            </div>
                            <span className="shrink-0 font-semibold text-slate-900">
                              {subtotal != null ? formatCurrency(subtotal, quote.currency) : '—'}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="flex items-center justify-between border-t border-slate-300 bg-slate-50/70 px-4 py-2.5">
                      <span className="text-[12px] font-semibold text-slate-600">Total</span>
                      <span className="text-[14px] font-bold text-slate-950">
                        {formatCurrency(quote.amount, quote.currency)}
                      </span>
                    </div>
                  </div>
                ) : null}

                <div className="mt-4 rounded-xl border border-slate-300 bg-slate-50/70 px-4 py-3">
                  <p className="text-[11px] font-semibold text-slate-500">Comentario técnico</p>
                  <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-6 text-slate-700">
                    {quote.technicalComment || 'El proveedor no dejó comentarios técnicos.'}
                  </p>
                </div>

                {(quote.revisions?.length ?? 0) > 1 ? (
                  <div className="mt-4 rounded-xl border border-slate-300 px-4 py-3">
                    <p className="text-[11px] font-semibold text-slate-500">Historial de la negociación</p>
                    <ul className="mt-2 space-y-2">
                      {[...(quote.revisions ?? [])]
                        .sort((a, b) => b.version - a.version)
                        .map((rev, idx, arr) => {
                          const prev = arr[idx + 1]; // versión anterior (más vieja)
                          const priceChanged = prev && prev.amount !== rev.amount;
                          const leadChanged = prev && prev.leadTimeDays !== rev.leadTimeDays;
                          const termsChanged = prev && (prev.paymentTerms ?? '') !== (rev.paymentTerms ?? '');
                          const isCurrent = idx === 0;
                          return (
                            <li
                              key={rev.id}
                              className={`rounded-lg border px-3 py-2 text-[12px] ${
                                isCurrent ? 'border-[#c4d4ff] bg-[#eef3ff]/50' : 'border-slate-200 bg-white'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800">
                                  Versión {rev.version}
                                  {isCurrent ? ' · vigente' : ''}
                                </span>
                                <span className="text-[11px] text-slate-600">
                                  {new Intl.DateTimeFormat('es-AR', {
                                    day: '2-digit',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  }).format(new Date(rev.createdAt))}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                                <span className={priceChanged ? 'font-semibold text-[#1847ff]' : ''}>
                                  {formatCurrency(rev.amount, rev.currency)}
                                  {priceChanged && prev ? ` (antes ${formatCurrency(prev.amount, prev.currency)})` : ''}
                                </span>
                                <span className={leadChanged ? 'font-semibold text-[#1847ff]' : ''}>
                                  Plazo: {typeof rev.leadTimeDays === 'number' ? `${rev.leadTimeDays} días` : 'a convenir'}
                                </span>
                                {rev.paymentTerms ? (
                                  <span className={termsChanged ? 'font-semibold text-[#1847ff]' : ''}>
                                    Pago: {rev.paymentTerms}
                                  </span>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                    </ul>
                    <p className="mt-2 text-[10px] leading-4 text-slate-600">
                      Cada vez que el proveedor actualiza su propuesta se guarda una versión. En violeta, lo que cambió respecto de la anterior.
                    </p>
                  </div>
                ) : null}

                <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-slate-300 pt-4">
                  {quote.status === 'AWARDED' ? (
                    <span className="inline-flex items-center gap-2 rounded-xl bg-emerald-100 px-4 py-2.5 text-[13px] font-semibold text-emerald-700">
                      <Icon className="h-4 w-4" name="check" />
                      Le asignaste la compra a este proveedor
                    </span>
                  ) : quote.status === 'REJECTED' ? (
                    <span className="inline-flex items-center rounded-xl bg-slate-100 px-4 py-2.5 text-[13px] font-semibold text-slate-500">
                      Esta cotización no fue seleccionada
                    </span>
                  ) : null}

                  <Link
                    className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
                    href={request ? `/dashboard/comprador/solicitudes/${request.id}` : '/dashboard/comprador/solicitudes'}
                  >
                    Ver solicitud completa
                  </Link>

                  {canAward ? (
                    <button
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1847ff] px-5 sm:w-auto text-[13px] font-semibold text-white shadow-[0_14px_30px_rgba(24,71,255,0.24)] transition hover:bg-[#0f3ff5] disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={awarding}
                      onClick={() => void handleAward()}
                      type="button"
                    >
                      <Icon className="h-4 w-4" name="check" />
                      {awarding ? 'Asignando...' : 'Asignar compra'}
                    </button>
                  ) : null}
                </div>
              </section>

              <section data-tour="quote-chat" className="flex h-[560px] min-w-0 flex-col sm:h-[620px] overflow-hidden rounded-[12px] border border-slate-300 bg-white">
                <ConversationPanel
                  mode="quote"
                  quoteId={quote.id}
                  session={session}
                  title="Chat con el proveedor"
                />
              </section>
            </div>

            {/* ---------- Timeline + consejo ---------- */}
            <div data-tour="quote-timeline" className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_440px]">
              <section className="min-w-0 rounded-[12px] border border-slate-300 bg-white p-4 sm:p-5">
                <h2 className="text-[17px] font-bold tracking-[-0.02em] text-slate-950">Estado de la cotización</h2>

                <div className="mt-6 flex items-start">
                  {timeline.map((step, index) => (
                    <div className="relative flex min-w-0 flex-1 flex-col items-center text-center" key={step.label}>
                      {index > 0 ? (
                        <span
                          className={`absolute right-1/2 top-[11px] h-0.5 w-full ${
                            step.done ? 'bg-[#1847ff]' : 'bg-slate-200'
                          }`}
                        />
                      ) : null}

                      <span
                        className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white ${
                          step.done
                            ? step.current
                              ? 'border-[#1847ff] text-[#1847ff]'
                              : 'border-[#1847ff] bg-[#1847ff] text-white'
                            : 'border-slate-300 text-transparent'
                        }`}
                      >
                        {step.done && !step.current ? <Icon className="h-3 w-3" name="check" /> : null}
                        {!step.done ? <span className="h-2 w-2 rounded-full bg-slate-300" /> : null}
                      </span>

                      <p
                        className={`mt-3 px-0.5 text-[10.5px] font-semibold leading-tight sm:px-1 sm:text-[12px] ${
                          step.done ? 'text-slate-950' : 'text-slate-600'
                        }`}
                      >
                        {step.label}
                      </p>
                      <p className="mt-1 text-[10px] text-slate-600 sm:text-[11px]">
                        {step.date ? formatDateTime(step.date) : '—'}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="min-w-0 rounded-[12px] border border-[#dbe6ff] bg-[#dbe6ff] p-4 sm:p-5">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 text-[#1847ff]">
                    <Icon name="info" />
                  </span>
                  <div>
                    <p className="text-[13px] font-bold text-[#1e293b]">Consejo ATAR</p>
                    <p className="mt-1 text-[12px] leading-6 text-[#475569]">
                      Compará esta cotización con las otras propuestas de la solicitud antes de asignar la compra.
                    </p>
                  </div>
                </div>

                <Link
                  className="mt-4 inline-flex items-center gap-2 text-[12px] font-bold text-[#1847ff] transition hover:text-[#0f3ff5]"
                  href={request ? `/dashboard/comprador/solicitudes/${request.id}` : '/dashboard/comprador/solicitudes'}
                >
                  Ver otras cotizaciones
                  <Icon className="h-3.5 w-3.5" name="arrow-right" />
                </Link>
              </section>
            </div>
          </>
        )}
      </div>
      {request ? (
        <IssueOrderDialog
          justAwarded
          onClose={() => {
            setIssueOpen(false);
            setMessage('Te queda pendiente emitir la orden de compra: sin ella el proveedor no puede empezar.');
          }}
          onIssued={() => {
            setIssueOpen(false);
            setMessage('Orden de compra emitida y enviada al proveedor. Te avisamos cuando la confirme.');
          }}
          open={issueOpen}
          requestId={request.id}
          supplierName={quote?.supplierCompany?.name}
          token={session?.accessToken}
        />
      ) : null}
    </div>
  );
}

function MetricCard({
  icon,
  label,
  highlight = false,
  children,
}: {
  icon: IconName;
  label: string;
  highlight?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 ${
        highlight ? 'border-[#1847ff] bg-[#eef3ff]' : 'border-slate-300 bg-[#f4f6fb]'
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
          highlight ? 'bg-white text-[#1847ff]' : 'bg-[#dbe6ff] text-[#1847ff]'
        }`}
      >
        <Icon name={icon} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-medium text-slate-600">{label}</p>
        <div className="mt-0.5">{children}</div>
      </div>
    </div>
  );
}

function SpecRow({
  index,
  label,
  children,
}: {
  index: number;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`flex flex-col gap-0.5 px-3 py-2.5 text-[13px] sm:flex-row sm:items-start sm:gap-4 sm:px-4 ${index % 2 === 0 ? 'bg-slate-50/70' : 'bg-white'}`}
    >
      <dt className="text-[12px] text-slate-500 sm:w-44 sm:shrink-0 sm:text-[13px]">{label}</dt>
      <dd className="min-w-0 flex-1 break-words font-medium text-slate-900">{children}</dd>
    </div>
  );
}
