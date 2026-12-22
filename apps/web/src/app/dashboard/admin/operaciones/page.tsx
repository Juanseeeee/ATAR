'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import AdminShell from '@/components/dashboard/admin-shell';
import { money, shortDate, STATE_TONE } from '@/components/operations/operation-utils';
import { OrderTrackingPanel } from '@/components/operations/order-tracking-panel';
import { LoadingState } from '@/components/ui/spinner';
import { atarApi, type OperationsOverviewRecord } from '@/lib/atar-api';

const card = 'rounded-[18px] border border-slate-200 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]';

type Filter = 'all' | 'open' | 'alerts' | 'delayed' | 'completed';

/**
 * Tablero de operaciones de ATAR: cada orden de compra con su numero de
 * trazabilidad, cumplimiento, comision generada / potencial y alertas. Desde
 * aca se corre el seguimiento automatico a mano.
 */
function OperationsBoard() {
  const { session } = useAuth();
  const token = session?.accessToken;
  const searchParams = useSearchParams();
  const [data, setData] = useState<OperationsOverviewRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(searchParams.get('operacion'));
  const [filter, setFilter] = useState<Filter>('open');
  const [search, setSearch] = useState('');
  const [running, setRunning] = useState(false);
  const [followUp, setFollowUp] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const overview = await atarApi.getOperationsOverview(token);
      setData(overview);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No se pudo cargar el tablero.');
    }
  }, [token]);

  useEffect(() => {
    // Diferido a una microtarea: la carga actualiza estado de forma asíncrona.
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.rows ?? []).filter((row) => {
      if (filter === 'open' && row.state === 'COMPLETED') return false;
      if (filter === 'completed' && row.state !== 'COMPLETED') return false;
      if (filter === 'alerts' && row.alerts === 0) return false;
      if (filter === 'delayed' && !row.delayed) return false;
      if (!term) return true;
      return [row.traceCode, row.title, row.buyer, row.supplier].some((value) => value?.toLowerCase().includes(term));
    });
  }, [data, filter, search]);

  async function runFollowUp() {
    if (!token) return;
    try {
      setRunning(true);
      setFollowUp(null);
      const result = await atarApi.runOperationsFollowUp(token);
      setFollowUp(
        result.sent > 0 ? `Se enviaron ${result.sent} avisos: ${result.details.slice(0, 6).join(' · ')}` : 'No había avisos nuevos para enviar.',
      );
      await load();
    } catch (runError) {
      setFollowUp(runError instanceof Error ? runError.message : 'No se pudo correr el seguimiento.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <AdminShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">Operaciones</h1>
            <p className="mt-1 text-sm text-slate-500">
              Cada orden de compra desde la consulta hasta la comisión: entregas, recepción, facturas y alertas.
            </p>
          </div>
          <button
            className="inline-flex h-10 items-center rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-60"
            disabled={running}
            onClick={() => void runFollowUp()}
            type="button"
          >
            {running ? 'Revisando…' : 'Correr seguimiento ahora'}
          </button>
        </div>
        {followUp ? <p className="mt-3 rounded-xl bg-indigo-50 px-4 py-2 text-sm text-indigo-900">{followUp}</p> : null}
        {error ? <p className="mt-3 rounded-xl bg-rose-50 px-4 py-2 text-sm text-rose-700">{error}</p> : null}

        {!data ? (
          <LoadingState label="Cargando operaciones…" />
        ) : (
          <>
            {/* Indicadores por moneda */}
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {data.totals.length === 0 ? (
                <p className={`${card} p-5 text-sm text-slate-500`}>Todavía no hay órdenes de compra.</p>
              ) : (
                data.totals.map((total) => (
                  <div key={total.currency} className={`${card} p-5`}>
                    <p className="text-sm font-semibold text-slate-500">
                      {total.currency} · {total.operations} operaciones
                    </p>
                    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                      {[
                        ['Negocios confirmados', total.confirmed],
                        ['Recibidos y aceptados', total.accepted],
                        ['Pendientes', total.pending],
                        ['Comisión potencial', total.commissionPotential],
                        ['Comisión generada', total.commissionGenerated],
                        ['Comisión por generar', total.commissionPending],
                      ].map(([label, value]) => (
                        <div key={label as string}>
                          <dt className="text-slate-500">{label}</dt>
                          <dd className="text-base font-bold text-slate-950">{money(value as number, total.currency)}</dd>
                        </div>
                      ))}
                      {total.buyerBonus > 0 ? (
                        <div>
                          <dt className="text-slate-500">Bonificaciones a compradores</dt>
                          <dd className="text-base font-bold text-emerald-700">{money(total.buyerBonus, total.currency)}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>
                ))
              )}
            </div>

            {/* Tabla */}
            <section className={`${card} mt-6 overflow-hidden`}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['open', 'Abiertas'],
                      ['alerts', 'Con alertas'],
                      ['delayed', 'Demoradas'],
                      ['completed', 'Completas'],
                      ['all', 'Todas'],
                    ] as Array<[Filter, string]>
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      className={`h-8 rounded-lg px-3 text-[13px] font-semibold ${
                        filter === value ? 'bg-slate-950 text-white' : 'border border-slate-300 text-slate-700'
                      }`}
                      onClick={() => setFilter(value)}
                      type="button"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  className="h-9 w-64 rounded-lg border border-slate-300 px-3 text-sm"
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar código, empresa o producto"
                  value={search}
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Operación</th>
                      <th className="px-4 py-2 font-semibold">Comprador ← Proveedor</th>
                      <th className="px-4 py-2 text-right font-semibold">OC</th>
                      <th className="px-4 py-2 font-semibold">Cumplimiento</th>
                      <th className="px-4 py-2 text-right font-semibold">Comisión generada</th>
                      <th className="px-4 py-2 font-semibold">Estado</th>
                      <th className="px-4 py-2 text-right font-semibold">Alertas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        key={row.requestId}
                        className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${selected === row.requestId ? 'bg-indigo-50/60' : ''}`}
                        onClick={() => setSelected(selected === row.requestId ? null : row.requestId)}
                      >
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-slate-900">{row.traceCode ?? '—'}</p>
                          <p className="max-w-[220px] truncate text-xs text-slate-500">{row.title}</p>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">
                          {row.buyer}
                          <span className="block text-xs text-slate-500">← {row.supplier}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium">{money(row.orderValue, row.currency)}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full bg-emerald-500" style={{ width: `${row.percent}%` }} />
                            </div>
                            <span className="text-xs font-semibold text-slate-700">{row.percent}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {money(row.commissionGenerated, row.currency)}
                          <span className="block text-xs text-slate-500">de {money(row.commissionPotential, row.currency)}</span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              row.delayed ? 'bg-rose-100 text-rose-700' : STATE_TONE[row.state]
                            }`}
                          >
                            {row.delayed ? 'Demorada' : row.stateLabel}
                          </span>
                          {row.promisedDate ? <span className="mt-0.5 block text-xs text-slate-500">{shortDate(row.promisedDate)}</span> : null}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {row.alerts > 0 ? (
                            <span title={row.alertMessages.join('\n')} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                              {row.alerts}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {rows.length === 0 ? (
                      <tr>
                        <td className="px-4 py-8 text-center text-sm text-slate-500" colSpan={7}>
                          No hay operaciones con ese filtro.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </section>

            {selected ? <OrderTrackingPanel key={selected} className="mt-6" onChanged={() => void load()} requestId={selected} /> : null}
          </>
        )}
      </div>
    </AdminShell>
  );
}

export default function AdminOperationsPage() {
  return (
    <Suspense fallback={<LoadingState label="Cargando operaciones…" />}>
      <OperationsBoard />
    </Suspense>
  );
}
