'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import AdminShell from '@/components/dashboard/admin-shell';
import { LoadingState } from '@/components/ui/spinner';
import {
  atarApi,
  type CurrencyTotals,
  type FeeSettingsRecord,
  type MonetizationOperation,
  type MonetizationOperationsResponse,
  type PositioningAdminOverview,
} from '@/lib/atar-api';

const card = 'rounded-[18px] border border-slate-200 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]';

function money(amount: number | null | undefined, currency: string) {
  if (typeof amount !== 'number') return '—';
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
}

function totals(values: CurrencyTotals | { currency: string; amount: number }[]) {
  const entries = Array.isArray(values)
    ? values.map((v) => [v.currency, v.amount] as const)
    : Object.entries(values);
  const visible = entries.filter(([, amount]) => amount !== 0);
  if (visible.length === 0) return '—';
  return visible.map(([currency, amount]) => money(amount, currency)).join(' · ');
}

function pct(value: number | null | undefined) {
  if (typeof value !== 'number') return '—';
  return `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(value)}%`;
}

function date(value: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}

const REQUEST_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Borrador',
  PUBLISHED: 'Abierta',
  REVIEWING: 'En revisión',
  AWARDED: 'Adjudicada',
  NEGOTIATING: 'Negociando',
  ORDER_ISSUED: 'Orden emitida',
  COMPLETED: 'Concretada',
  CANCELLED: 'Cancelada',
};

const COMMISSION_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  INVOICED: 'Liquidada',
  PAID: 'Cobrada',
  VOID: 'Anulada',
  ADJUSTED: 'Ajustada',
};

type StageFilter = 'all' | 'awarded' | 'completed';

function exportCsv(rows: MonetizationOperation[]) {
  const header = [
    'Fecha', 'Pedido', 'Estado pedido', 'Comprador', 'Proveedor', 'Vendedor', 'Moneda',
    'Neto', '% ATAR', 'Comisión ATAR', '% Vendedor', 'Comisión vendedor', 'Precio cliente',
    'Adjudicada', 'Estado comisión ATAR', 'Estado comisión vendedor',
  ];
  const cell = (v: unknown) => {
    const text = v === null || v === undefined ? '' : String(v);
    return /[",;\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = rows.map((r) =>
    [
      r.createdAt.slice(0, 10), r.request.title, REQUEST_STATUS_LABEL[r.request.status] ?? r.request.status,
      r.buyerCompany?.name, r.supplierCompany?.name, r.seller?.name, r.currency,
      r.netAmount, r.platformFeePercent, r.platformFeeAmount, r.sellerFeePercent, r.sellerFeeAmount, r.grossAmount,
      r.isAwarded ? 'Sí' : 'No', r.platformCommission?.status ?? '', r.sellerCommission?.status ?? '',
    ].map(cell).join(','),
  );
  const blob = new Blob([`﻿${[header.join(','), ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `atar-operaciones-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Panel de monetización de ATAR: todo lo que pasa, operación por operación
 * (comprador, proveedor, vendedor, neto y comisiones), los planes de
 * posicionamiento contratados y la configuración de las comisiones.
 */
export default function AdminMonetizationPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? null;
  const [operations, setOperations] = useState<MonetizationOperationsResponse | null>(null);
  const [positioning, setPositioning] = useState<PositioningAdminOverview | null>(null);
  const [settings, setSettings] = useState<FeeSettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState<StageFilter>('all');
  const [planDrafts, setPlanDrafts] = useState<Record<string, { priceMonthly: string; name: string; tagline: string; features: string; isActive: boolean }>>({});
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [bonusDraft, setBonusDraft] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [ops, pos, cfg] = await Promise.all([
        atarApi.getMonetizationOperations(
          { from: from || undefined, to: to ? `${to}T23:59:59` : undefined },
          token,
        ),
        atarApi.getPositioningAdmin(token),
        atarApi.getFeeSettings(token),
      ]);
      setOperations(ops);
      setPositioning(pos);
      setSettings(cfg);
      setPlanDrafts(
        Object.fromEntries(
          pos.plans.map((plan) => [
            plan.id,
            {
              priceMonthly: String(plan.priceMonthly),
              name: plan.name,
              tagline: plan.tagline ?? '',
              features: plan.features.join('\n'),
              isActive: plan.isActive,
            },
          ]),
        ),
      );
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error && loadError.message ? loadError.message : 'No pudimos cargar la monetización.');
    } finally {
      setLoading(false);
    }
  }, [token, from, to]);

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
    return (operations?.items ?? []).filter((row) => {
      if (stage === 'awarded' && !row.isAwarded) return false;
      if (stage === 'completed' && !row.isCompleted) return false;
      if (!term) return true;
      return [row.request.title, row.buyerCompany?.name, row.supplierCompany?.name, row.seller?.name]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(term));
    });
  }, [operations, search, stage]);

  async function saveSellerPercent(value: number) {
    if (!token) return;
    setSavingSettings(true);
    try {
      setSettings(await atarApi.updateFeeSettings(value, token));
      setNotice(`Comisión del vendedor: ${pct(value)} para las cotizaciones nuevas.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No pudimos guardar.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function saveBuyerBonus() {
    if (!token || bonusDraft === null) return;
    const value = Number(bonusDraft.replace(',', '.'));
    if (!Number.isFinite(value) || value < 0 || value > 5) {
      setError('La bonificación tiene que estar entre 0% y 5%.');
      return;
    }
    setSavingSettings(true);
    try {
      setSettings(await atarApi.updateBuyerBonus(value, token));
      setBonusDraft(null);
      setNotice(
        value > 0
          ? `Bonificación al comprador: ${pct(value)} de cada entrega recibida desde ahora.`
          : 'Bonificación al comprador desactivada.',
      );
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No pudimos guardar.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function savePlan(planId: string) {
    const draft = planDrafts[planId];
    if (!token || !draft) return;
    const price = Number(draft.priceMonthly.replace(',', '.'));
    if (!Number.isFinite(price) || price < 0) {
      setError('El precio del plan no es válido.');
      return;
    }
    setSavingPlanId(planId);
    try {
      await atarApi.updatePositioningPlan(
        planId,
        {
          name: draft.name,
          tagline: draft.tagline,
          priceMonthly: price,
          isActive: draft.isActive,
          features: draft.features.split('\n').map((f) => f.trim()).filter(Boolean),
        },
        token,
      );
      setNotice('Plan guardado. El precio nuevo vale para las contrataciones nuevas.');
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No pudimos guardar el plan.');
    } finally {
      setSavingPlanId(null);
    }
  }

  const summary = operations?.summary;

  return (
    <AdminShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">ATAR</p>
          <h1 className="mt-1 text-[30px] font-bold tracking-[-0.03em] text-slate-950">Monetización</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Comisiones por venta (ATAR y vendedor, sumadas al precio), planes de posicionamiento y cada operación de la
            plataforma con quién compró, quién vendió y qué vendedor la atendió.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label className="flex flex-col gap-1 text-slate-500">
            Desde
            <input className="h-9 rounded-lg border border-slate-300 px-2 text-sm" onChange={(e) => setFrom(e.target.value)} type="date" value={from} />
          </label>
          <label className="flex flex-col gap-1 text-slate-500">
            Hasta
            <input className="h-9 rounded-lg border border-slate-300 px-2 text-sm" onChange={(e) => setTo(e.target.value)} type="date" value={to} />
          </label>
        </div>
      </div>

      {notice ? <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{error}</p> : null}

      {loading && !operations ? (
        <div className="mt-8">
          <LoadingState label="Cargando monetización..." />
        </div>
      ) : summary ? (
        <>
          {/* KPIs */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="GMV (ventas concretadas)" value={totals(summary.gmv)} hint={`${summary.completedCount} concretadas · ${summary.awardedCount} adjudicadas · ${summary.quotesCount} cotizaciones`} />
            <Kpi label="Comisión ATAR generada" value={totals(summary.platformFeesEarned)} hint={`Cobrada: ${totals(summary.platformFeesCollected)}`} accent />
            <Kpi label="Comisión ATAR proyectada" value={totals(summary.platformFeesProjected)} hint="Adjudicadas aún no concretadas" />
            <Kpi label="Planes de posicionamiento (MRR)" value={totals(summary.plansMrr)} hint={`${summary.activePlans} empresas con plan`} accent />
            <Kpi label="Volumen cotizado" value={totals(summary.quotedVolume)} hint="Precio al cliente, todas las cotizaciones" />
            <Kpi label="Comisión vendedores pendiente" value={totals(summary.sellerFeesPending)} hint="La pagan las empresas a sus vendedores" />
            <Kpi label="Comisión vendedores pagada" value={totals(summary.sellerFeesPaid)} hint="Marcada pagada por la empresa" />
            <Kpi label="Planes ya facturados" value={totals(positioning?.billed ?? [])} hint="Cargos incluidos en liquidaciones" />
          </div>

          {/* Configuración de comisiones */}
          {settings ? (
            <section className={`${card} mt-6 p-5`}>
              <h2 className="text-base font-semibold text-slate-950">Comisiones por venta</h2>
              <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-slate-500">Comisión de ATAR</p>
                  <p className="mt-1 text-lg font-bold text-slate-950">
                    {pct(settings.platformFeePercent)}{' '}
                    {!settings.isEnabled ? <span className="text-xs font-medium text-rose-600">(facturación desactivada)</span> : null}
                  </p>
                  <p className="text-xs text-slate-500">
                    Regla vigente: {settings.platformRuleLabel ?? '—'}. Se edita desde Facturación (reglas versionadas).
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Comisión del vendedor (se suma al precio)</p>
                  <div className="mt-1 flex gap-2">
                    {settings.sellerCommissionOptions.map((option) => (
                      <button
                        key={option}
                        className={`h-9 rounded-lg px-4 text-sm font-semibold transition disabled:opacity-60 ${
                          settings.sellerCommissionPercent === option
                            ? 'bg-slate-950 text-white'
                            : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                        disabled={savingSettings || settings.sellerCommissionPercent === option}
                        onClick={() => void saveSellerPercent(option)}
                        type="button"
                      >
                        {pct(option)}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Aplica solo si la venta la atiende un vendedor. Cada cotización congela el % del momento.
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Bonificación al comprador (la financia ATAR)</p>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      className="h-9 w-20 rounded-lg border border-slate-300 px-2 text-right text-sm"
                      inputMode="decimal"
                      onChange={(event) => setBonusDraft(event.target.value)}
                      value={bonusDraft ?? String(settings.buyerBonusPercent ?? 0).replace('.', ',')}
                    />
                    <span className="text-sm text-slate-600">%</span>
                    <button
                      className="h-9 rounded-lg bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-60"
                      disabled={savingSettings || bonusDraft === null}
                      onClick={() => void saveBuyerBonus()}
                      type="button"
                    >
                      Guardar
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Saldo a favor del comprador sobre el neto de cada entrega que confirma dentro de ATAR. 0% = apagada.
                    {settings.platformFeePercent !== null && (settings.buyerBonusPercent ?? 0) >= settings.platformFeePercent
                      ? ' Ojo: hoy supera o iguala la comisión de ATAR.'
                      : ''}
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* Operaciones */}
          <section className={`${card} mt-6 overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
              <h2 className="text-base font-semibold text-slate-950">Operaciones ({rows.length})</h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="h-9 w-56 rounded-lg border border-slate-300 px-3 text-sm"
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar pedido, empresa o vendedor"
                  value={search}
                />
                <select className="h-9 rounded-lg border border-slate-300 px-2 text-sm" onChange={(e) => setStage(e.target.value as StageFilter)} value={stage}>
                  <option value="all">Todas las cotizaciones</option>
                  <option value="awarded">Adjudicadas</option>
                  <option value="completed">Concretadas</option>
                </select>
                <button
                  className="h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  onClick={() => exportCsv(rows)}
                  type="button"
                >
                  Exportar CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.06em] text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Pedido</th>
                    <th className="px-4 py-2.5">Comprador</th>
                    <th className="px-4 py-2.5">Proveedor / vendedor</th>
                    <th className="px-4 py-2.5 text-right">Neto</th>
                    <th className="px-4 py-2.5 text-right">ATAR</th>
                    <th className="px-4 py-2.5 text-right">Vendedor</th>
                    <th className="px-4 py-2.5 text-right">Precio cliente</th>
                    <th className="px-4 py-2.5">Cobros</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.length === 0 ? (
                    <tr>
                      <td className="px-4 py-8 text-center text-slate-500" colSpan={8}>No hay operaciones con estos filtros.</td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr key={row.quoteId} className={row.isCompleted ? 'bg-emerald-50/40' : undefined}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{row.request.title}</p>
                          <p className="text-xs text-slate-500">
                            {date(row.createdAt)} · {REQUEST_STATUS_LABEL[row.request.status] ?? row.request.status}
                            {row.isAwarded ? ' · adjudicada a este proveedor' : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.buyerCompany?.name ?? '—'}</td>
                        <td className="px-4 py-3">
                          <p className="text-slate-800">{row.supplierCompany?.name ?? '—'}</p>
                          <p className="text-xs text-slate-500">{row.seller?.name ? `Vendedor: ${row.seller.name}` : 'Atendió el dueño'}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-slate-700">{money(row.netAmount, row.currency)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <p className="font-semibold text-slate-900">{money(row.platformFeeAmount, row.currency)}</p>
                          <p className="text-xs text-slate-500">{pct(row.platformFeePercent)}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <p className="text-slate-800">{row.sellerFeeAmount ? money(row.sellerFeeAmount, row.currency) : '—'}</p>
                          <p className="text-xs text-slate-500">{row.sellerFeePercent ? pct(row.sellerFeePercent) : ''}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-950">{money(row.grossAmount, row.currency)}</td>
                        <td className="px-4 py-3 text-xs">
                          {row.platformCommission ? (
                            <p className="text-slate-700">ATAR: {COMMISSION_STATUS_LABEL[row.platformCommission.status] ?? row.platformCommission.status}</p>
                          ) : row.isAwarded ? (
                            <p className="text-slate-500">ATAR: se genera al concretar</p>
                          ) : (
                            <p className="text-slate-400">—</p>
                          )}
                          {row.sellerCommission ? (
                            <p className="text-slate-700">
                              Vendedor: {row.sellerCommission.status === 'PAID' ? 'pagada' : row.sellerCommission.status === 'VOID' ? 'anulada' : 'pendiente'}
                            </p>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Planes de posicionamiento */}
          {positioning ? (
            <section className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_1fr]">
              <div className={`${card} p-5`}>
                <h2 className="text-base font-semibold text-slate-950">Planes de posicionamiento</h2>
                <p className="mt-1 text-xs text-slate-500">Se cobran como cargo fijo en la liquidación mensual. Un precio nuevo vale para las contrataciones nuevas.</p>
                <div className="mt-4 space-y-4">
                  {positioning.plans.map((plan) => {
                    const draft = planDrafts[plan.id];
                    if (!draft) return null;
                    const update = (patch: Partial<typeof draft>) =>
                      setPlanDrafts((current) => ({ ...current, [plan.id]: { ...draft, ...patch } }));
                    return (
                      <div key={plan.id} className="rounded-xl border border-slate-200 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">
                            Nivel {plan.tier} · {plan.code}{' '}
                            <span className="font-normal text-slate-500">· {plan.activeCount} empresas activas</span>
                          </p>
                          <label className="flex items-center gap-2 text-xs text-slate-600">
                            <input checked={draft.isActive} onChange={(e) => update({ isActive: e.target.checked })} type="checkbox" />
                            Disponible para contratar
                          </label>
                        </div>
                        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_120px]">
                          <input className="h-9 rounded-lg border border-slate-300 px-2 text-sm" onChange={(e) => update({ name: e.target.value })} value={draft.name} />
                          <input className="h-9 rounded-lg border border-slate-300 px-2 text-sm" onChange={(e) => update({ tagline: e.target.value })} value={draft.tagline} />
                          <label className="flex h-9 items-center rounded-lg border border-slate-300 px-2 text-sm">
                            <span className="text-slate-400">{plan.currency}</span>
                            <input className="w-full bg-transparent px-1 text-right outline-none" inputMode="decimal" onChange={(e) => update({ priceMonthly: e.target.value })} value={draft.priceMonthly} />
                          </label>
                        </div>
                        <textarea
                          className="mt-2 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          onChange={(e) => update({ features: e.target.value })}
                          rows={3}
                          value={draft.features}
                        />
                        <div className="mt-2 flex justify-end">
                          <button
                            className="h-9 rounded-lg bg-slate-950 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                            disabled={savingPlanId !== null}
                            onClick={() => void savePlan(plan.id)}
                            type="button"
                          >
                            {savingPlanId === plan.id ? 'Guardando...' : 'Guardar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className={`${card} overflow-hidden`}>
                <p className="border-b border-slate-200 px-5 py-3 text-base font-semibold text-slate-950">
                  Empresas con plan · MRR {totals(positioning.mrr)}
                </p>
                {positioning.subscriptions.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm text-slate-500">Todavía ninguna empresa contrató un plan.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {positioning.subscriptions.map((sub) => (
                      <li key={sub.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div>
                          <p className="font-medium text-slate-900">{sub.companyName}</p>
                          <p className="text-xs text-slate-500">
                            {sub.planName} · desde {date(sub.startedAt)}
                            {sub.cancelledAt ? ` · cancelado ${date(sub.cancelledAt)}` : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-slate-900">{money(sub.priceMonthly, sub.currency)}</p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              sub.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {sub.status === 'ACTIVE' ? 'Activo' : 'Cancelado'}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </AdminShell>
  );
}

function Kpi({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <div className={`${card} p-4 ${accent ? 'border-amber-200 bg-amber-50/40' : ''}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">{label}</p>
      <p className="mt-1.5 text-xl font-bold text-slate-950">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
