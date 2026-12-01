'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import SupplierDashboardShell from '@/components/dashboard/supplier-dashboard-shell';
import { LoadingState } from '@/components/ui/spinner';
import Stars from '@/components/ui/stars';
import { atarApi, type ReceivedRatingsRecord } from '@/lib/atar-api';

const card = 'rounded-[18px] border border-slate-300 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.07)]';

function formatDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}

function formatAverage(value: number) {
  return new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join('') || 'CL'
  );
}

/**
 * Calificaciones que los compradores le dejaron a la empresa. El asistente
 * las usa (junto con distancia y precio) para recomendar proveedores.
 */
export default function SupplierRatingsPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? null;
  const [data, setData] = useState<ReceivedRatingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getReceivedRatings(token)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error && loadError.message ? loadError.message : 'No pudimos cargar tus calificaciones.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const count = data?.count ?? 0;
  const average = data?.average ?? null;
  const distribution = [5, 4, 3, 2, 1].map((score) => {
    const scoreCount = data?.distribution.find((item) => item.score === score)?.count ?? 0;
    return { score, count: scoreCount, percent: count > 0 ? Math.round((scoreCount / count) * 100) : 0 };
  });
  const ratings = [...(data?.ratings ?? [])].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  const isLoading = loading && Boolean(token);

  return (
    <SupplierDashboardShell searchPlaceholder="Buscar clientes u operaciones..." session={session}>
      <div>
        <p className="hidden text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500 sm:block">Tu empresa</p>
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.03em] text-slate-900 sm:mt-1 sm:text-[36px]">Calificaciones</h1>
        <p className="mt-1 text-[13px] text-slate-500 sm:mt-0.5 sm:text-[15px]">
          Lo que opinan tus clientes. El asistente las tiene en cuenta al recomendar proveedores.
        </p>
      </div>

      {error ? (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-100 px-4 py-3 text-sm text-rose-700">{error}</div>
      ) : null}

      <div className="mt-4 grid gap-4 pb-4 sm:mt-5 sm:gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        {/* Resumen */}
        <section className={`${card} p-5`} data-tour="reviews-kpis">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">Rating general</p>
          {isLoading ? (
            <div className="py-8">
              <LoadingState label="Cargando..." />
            </div>
          ) : (
            <>
              <div className="mt-2 flex items-end gap-3">
                <p className="text-[44px] font-bold leading-none tracking-tight text-slate-950">
                  {average !== null && count > 0 ? formatAverage(average) : '—'}
                </p>
                <div className="mb-1">
                  <Stars size={20} value={average ?? 0} />
                </div>
              </div>
              <p className="mt-2 text-[13px] text-slate-500">
                {count === 0
                  ? 'Sin calificaciones todavía'
                  : `Basado en ${count} ${count === 1 ? 'calificación' : 'calificaciones'}`}
              </p>

              <div className="mt-4 space-y-2">
                {distribution.map((row) => (
                  <div className="flex items-center gap-3" key={row.score}>
                    <span className="w-[74px] shrink-0 text-[12px] text-slate-600">
                      {row.score} {row.score === 1 ? 'estrella' : 'estrellas'}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-amber-400 transition-[width]" style={{ width: `${row.percent}%` }} />
                    </div>
                    <span className="w-8 shrink-0 text-right text-[12px] tabular-nums text-slate-500">{row.count}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Lista */}
        <section data-tour="reviews-list">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-slate-900 sm:text-[18px]">Opiniones de tus clientes</h2>
            {!isLoading && count > 0 ? <span className="text-[13px] text-slate-500">{ratings.length}</span> : null}
          </div>

          {isLoading ? (
            <div className={`${card} px-4 py-10`}>
              <LoadingState label="Cargando calificaciones..." />
            </div>
          ) : ratings.length === 0 ? (
            <div className="rounded-[18px] border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
              <p className="text-[15px] font-semibold text-slate-800">Todavía no tenés calificaciones</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] text-slate-500">
                Cuando un cliente te califique después de una compra, lo vas a ver acá.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {ratings.map((rating) => (
                <article className={`${card} p-4 sm:p-5`} key={rating.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[12px] font-bold text-indigo-600">
                        {initials(rating.authorName)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold text-slate-900">{rating.authorName}</p>
                        <p className="text-[12px] text-slate-500">{formatDate(rating.updatedAt)}</p>
                      </div>
                    </div>
                    <Stars size={16} value={rating.score} />
                  </div>
                  {rating.comment ? (
                    <p className="mt-3 whitespace-pre-line text-[14px] leading-relaxed text-slate-700">{rating.comment}</p>
                  ) : (
                    <p className="mt-3 text-[13px] italic text-slate-400">Sin comentario.</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </SupplierDashboardShell>
  );
}
