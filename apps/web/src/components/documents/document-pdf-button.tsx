'use client';

import { useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import { atarApi, type DocumentPdfKind } from '@/lib/atar-api';
import { openBlob, prepareFileWindow } from '@/lib/open-file';

const LABELS: Record<DocumentPdfKind, string> = {
  request: 'Solicitud de pedido (PDF)',
  quote: 'Cotización (PDF)',
  order: 'Orden de compra (PDF)',
};

/**
 * Botón que genera el PDF en la API y lo abre en el visor del navegador.
 * `id` es el de la solicitud (request/order) o el de la cotización (quote).
 */
export function DocumentPdfButton({
  kind,
  id,
  label,
  variant = 'outline',
  className = '',
}: {
  kind: DocumentPdfKind;
  id: string;
  label?: string;
  variant?: 'outline' | 'solid' | 'link';
  className?: string;
}) {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = session?.accessToken;

  async function handleClick() {
    if (!token || busy) return;
    setError(null);
    setBusy(true);
    // La pestaña se abre ya, dentro del click: si no, el iPhone la bloquea.
    const target = prepareFileWindow();
    try {
      const { blob, fileName } = await atarApi.getDocumentPdf(kind, id, token);
      openBlob(blob, fileName, target);
    } catch (pdfError) {
      target?.close();
      setError(pdfError instanceof Error ? pdfError.message : 'No se pudo generar el PDF.');
    } finally {
      setBusy(false);
    }
  }

  const styles = {
    outline:
      'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-[13px] font-semibold text-slate-700 shadow-sm transition hover:border-indigo-300 hover:text-indigo-700',
    solid:
      'inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-indigo-500',
    link: 'inline-flex items-center gap-1.5 text-[13px] font-semibold text-indigo-600 hover:text-indigo-500',
  }[variant];

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        className={`${styles} disabled:cursor-wait disabled:opacity-60 ${className}`}
        disabled={!token || busy}
        onClick={() => void handleClick()}
        type="button"
      >
        <svg aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24">
          <path
            d="M14 2H7a2 2 0 00-2 2v16a2 2 0 002 2h10a2 2 0 002-2V8zM14 2v6h5M12 12v6m0 0l-2.5-2.5M12 18l2.5-2.5"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
          />
        </svg>
        {busy ? 'Generando…' : label ?? LABELS[kind]}
      </button>
      {error ? <span className="text-[12px] text-rose-600">{error}</span> : null}
    </span>
  );
}
