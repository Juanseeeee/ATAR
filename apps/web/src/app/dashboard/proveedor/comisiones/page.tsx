'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import SupplierDashboardShell from '@/components/dashboard/supplier-dashboard-shell';
import { LoadingState } from '@/components/ui/spinner';
import { atarApi, type CurrencyTotals, type SellerCommissionsResponse } from '@/lib/atar-api';

const card = 'rounded-[18px] border border-slate-300 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.07)]';

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
}

function formatTotals(totals: CurrencyTotals) {
  const entries = Object.entries(totals).filter(([, amount]) => amount > 0);
  if (entries.length === 0) return '—';
  return entries.map(([currency, amount]) => formatMoney(amount, currency)).join(' · ');
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}

function formatPercent(value: number) {
  return `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(value)}%`;
}

/**
 * Comisiones de vendedor: se suman al precio de cada cotización y, cuando la
 * venta se concreta, quedan registradas acá. La empresa se las paga a su
 * vendedor y la marca como pagada. El vendedor ve solo las suyas.
 */
export default function SellerCommissionsPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? null;
  const [data, setData] = useState<SellerCommissionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setData(await atarApi.getSellerCommissions(token));
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error && loadError.message ? loadError.message : 'No pudimos cargar las comisiones.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getSellerCommissions(token)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error && loadError.message ? loadError.message : 'No pudimos cargar las comisiones.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function markPaid(id: string) {
    if (!token) return;
    setBusyId(id);
    try {
      await atarApi.markSellerCommissionPaid(id, token);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error && actionError.message ? actionError.message : 'No pudimos marcarla como pagada.');
    } finally {
      setBusyId(null);
    }
  }

  const canManage = data?.canManage ?? false;

  return (
    <SupplierDashboardShell searchPlaceholder="Buscar clientes u operaciones..." session={session}>
      <div>
        <p className="hidden text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500 sm:block">
          {canManage ? 'Tu empresa' : 'Tu trabajo'}
        </p>
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.03em] text-slate-900 sm:mt-1 sm:text-[36px]">
          Comisiones
        </h1>
        <p className="mt-1 text-[13px] text-slate-500 sm:mt-0.5 sm:text-[15px]">
          {canManage
            ? 'La comisión de cada vendedor se suma al precio de la cotización. Cuando se la pagás, marcala como pagada.'
            : 'Lo que ganás por cada venta concretada. Se suma al precio de tus cotizaciones y te la paga tu empresa.'}
        </p>
      </div>

      {error ? (
        <p className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>
      ) : null}

      {loading && token ? (
        <div className="mt-8">
          <LoadingState label="Cargando comisiones..." />
        </div>
      ) : data ? (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className={`${card} p-5`}>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-700">Pendientes de pago</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">{formatTotals(data.totals.pending)}</p>
            </div>
            <div className={`${card} p-5`}>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700">Pagadas</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">{formatTotals(data.totals.paid)}</p>
            </div>
          </div>

          {canManage && data.bySeller.length > 0 ? (
            <section className={`${card} mt-6 overflow-hidden`}>
              <p className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-900">Por vendedor</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-[0.08em] text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Vendedor</th>
                      <th className="px-5 py-2.5">Ventas</th>
                      <th className="px-5 py-2.5">Pendiente</th>
                      <th className="px-5 py-2.5">Pagado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.bySeller.map((row) => (
                      <tr key={row.sellerUserId}>
                        <td className="px-5 py-3 font-medium text-slate-900">{row.name ?? 'Vendedor'}</td>
                        <td className="px-5 py-3 text-slate-600">{row.count}</td>
                        <td className="px-5 py-3 text-amber-800">{formatTotals(row.pending)}</td>
                        <td className="px-5 py-3 text-emerald-700">{formatTotals(row.paid)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className={`${card} mt-6 overflow-hidden`}>
            <p className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-900">Ventas concretadas</p>
            {data.items.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                Todavía no hay ventas concretadas con comisión de vendedor.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-[0.08em] text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Fecha</th>
                      <th className="px-5 py-2.5">Pedido</th>
                      <th className="px-5 py-2.5">Cliente</th>
                      {canManage ? <th className="px-5 py-2.5">Vendedor</th> : null}
                      <th className="px-5 py-2.5">Venta (neto)</th>
                      <th className="px-5 py-2.5">Comisión</th>
                      <th className="px-5 py-2.5">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.items.map((item) => (
                      <tr key={item.id}>
                        <td className="whitespace-nowrap px-5 py-3 text-slate-600">{formatDate(item.createdAt)}</td>
                        <td className="px-5 py-3 font-medium text-slate-900">{item.request.title}</td>
                        <td className="px-5 py-3 text-slate-600">{item.buyerCompany?.name ?? '—'}</td>
                        {canManage ? <td className="px-5 py-3 text-slate-600">{item.seller.name ?? item.seller.email}</td> : null}
                        <td className="whitespace-nowrap px-5 py-3 text-slate-600">{formatMoney(item.baseAmount, item.currency)}</td>
                        <td className="whitespace-nowrap px-5 py-3 font-semibold text-slate-900">
                          {formatMoney(item.amount, item.currency)}
                          <span className="ml-1 text-xs font-normal text-slate-500">({formatPercent(item.ratePercent)})</span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3">
                          {item.status === 'PAID' ? (
                            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                              Pagada{item.paidAt ? ` · ${formatDate(item.paidAt)}` : ''}
                            </span>
                          ) : item.status === 'VOID' ? (
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">Anulada</span>
                          ) : canManage ? (
                            <button
                              className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
                              disabled={busyId !== null}
                              onClick={() => void markPaid(item.id)}
                              type="button"
                            >
                              {busyId === item.id ? 'Guardando...' : 'Marcar pagada'}
                            </button>
                          ) : (
                            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Pendiente</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </SupplierDashboardShell>
  );
}
