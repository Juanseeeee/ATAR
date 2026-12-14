'use client';

import { useState } from 'react';
import { atarApi } from '@/lib/atar-api';
import { openBlob, prepareFileWindow } from '@/lib/open-file';

/**
 * "¿Emitir la orden de compra?" Se abre apenas el comprador asigna la compra
 * (y desde el aviso de "falta emitir la OC"). Al confirmar: se emite, se
 * descarga el PDF y al proveedor le llega en el chat junto con el aviso.
 */
export function IssueOrderDialog({
  open,
  requestId,
  supplierName,
  token,
  justAwarded = false,
  onClose,
  onIssued,
}: {
  open: boolean;
  requestId: string;
  supplierName?: string | null;
  token: string | null | undefined;
  justAwarded?: boolean;
  onClose: () => void;
  onIssued: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;
  const supplier = supplierName || 'el proveedor';

  async function handleIssue() {
    if (!token || busy) return;
    setBusy(true);
    setError(null);
    // La pestaña del PDF se abre dentro del click (si no, el iPhone la bloquea).
    const target = prepareFileWindow('Emitiendo la orden de compra…');
    try {
      const { blob, fileName } = await atarApi.issueOrder(requestId, token);
      openBlob(blob, fileName, target);
      onIssued();
    } catch (issueError) {
      target?.close();
      setError(issueError instanceof Error ? issueError.message : 'No se pudo emitir la orden de compra.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
      role="dialog"
    >
      <div className="w-full max-w-[460px] rounded-t-[22px] bg-white p-5 shadow-[0_30px_80px_rgba(15,23,42,0.35)] sm:rounded-[20px] sm:p-6">
        {justAwarded ? (
          <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-[12px] font-semibold text-emerald-700">
            ✓ Le asignaste la compra a {supplier}
          </p>
        ) : null}
        <h2 className="mt-3 text-[20px] font-bold leading-tight tracking-[-0.02em] text-slate-950">
          ¿Emitimos la orden de compra?
        </h2>
        <p className="mt-2 text-[14px] leading-6 text-slate-600">
          Es necesaria para continuar: le confirma la compra a {supplier} y, sin ella, no puede empezar a preparar el
          pedido.
        </p>
        <ul className="mt-3 space-y-1.5 text-[13px] text-slate-600">
          <li className="flex gap-2">
            <span className="text-indigo-600">1.</span> Se descarga la orden de compra en PDF.
          </li>
          <li className="flex gap-2">
            <span className="text-indigo-600">2.</span> Le llega a {supplier} por el chat, con un aviso.
          </li>
          <li className="flex gap-2">
            <span className="text-indigo-600">3.</span> Te vamos avisando cada paso hasta la entrega.
          </li>
        </ul>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{error}</p> : null}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            className="h-11 rounded-xl border border-slate-300 px-4 text-[14px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            disabled={busy}
            onClick={onClose}
            type="button"
          >
            Más tarde
          </button>
          <button
            className="h-11 rounded-xl bg-indigo-600 px-5 text-[14px] font-semibold text-white shadow-[0_12px_28px_rgba(79,70,229,0.3)] transition hover:bg-indigo-500 disabled:cursor-wait disabled:opacity-60"
            disabled={busy || !token}
            onClick={() => void handleIssue()}
            type="button"
          >
            {busy ? 'Emitiendo…' : 'Emitir y descargar orden de compra'}
          </button>
        </div>
      </div>
    </div>
  );
}
