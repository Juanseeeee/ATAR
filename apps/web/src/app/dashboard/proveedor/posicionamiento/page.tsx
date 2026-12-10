'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import SupplierDashboardShell from '@/components/dashboard/supplier-dashboard-shell';
import { LoadingState } from '@/components/ui/spinner';
import { atarApi, type PositioningOverview } from '@/lib/atar-api';

function formatPrice(amount: number, currency: string) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(value));
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** El plan del medio es el recomendado. */
const RECOMMENDED_TIER = 2;

/**
 * Planes de posicionamiento: la empresa paga un fijo mensual para aparecer
 * antes en ATARIA y en el directorio, siempre con la etiqueta «Destacado».
 * Contrata el dueño; un vendedor ve los planes y le avisa a su empresa.
 */
export default function SupplierPositioningPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? null;
  const [data, setData] = useState<PositioningOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmPlanId, setConfirmPlanId] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getPositioning(token)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError, 'No pudimos cargar los planes.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function subscribe(planId: string) {
    if (!token) return;
    setBusyPlanId(planId);
    setNotice(null);
    try {
      const next = await atarApi.subscribePositioning(planId, token);
      setData(next);
      setConfirmPlanId(null);
      setNotice(`¡Listo! Tu empresa ya tiene el plan ${next.current?.planName ?? ''}. Desde ahora aparece como «Destacado».`);
    } catch (actionError) {
      setError(errorMessage(actionError, 'No pudimos contratar el plan.'));
    } finally {
      setBusyPlanId(null);
    }
  }

  async function cancel() {
    if (!token) return;
    setBusyPlanId('cancel');
    setNotice(null);
    try {
      setData(await atarApi.cancelPositioning(token));
      setNotice('Cancelaste el plan. Se cobra el mes en curso y no se renueva.');
    } catch (actionError) {
      setError(errorMessage(actionError, 'No pudimos cancelar el plan.'));
    } finally {
      setBusyPlanId(null);
    }
  }

  async function suggest(planId: string) {
    if (!token) return;
    setBusyPlanId(planId);
    setNotice(null);
    try {
      await atarApi.suggestPositioning(planId, token);
      setNotice('Le avisamos a tu empresa que te interesa este plan. 👍');
    } catch (actionError) {
      setError(errorMessage(actionError, 'No pudimos avisarle a tu empresa.'));
    } finally {
      setBusyPlanId(null);
    }
  }

  const current = data?.current ?? null;
  const canManage = data?.canManage ?? false;

  return (
    <SupplierDashboardShell searchPlaceholder="Buscar clientes u operaciones..." session={session}>
      <section className="relative overflow-hidden rounded-[24px] bg-[linear-gradient(135deg,#0f172a_0%,#1e293b_55%,#78350f_130%)] px-6 py-8 text-white shadow-[0_18px_40px_rgba(15,23,42,0.25)] sm:px-10 sm:py-10">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-950">
          ★ Posicionamiento
        </span>
        <h1 className="mt-4 max-w-2xl text-[28px] font-bold leading-tight tracking-[-0.03em] sm:text-[40px]">
          Que los compradores te vean primero.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-white/80">
          Cuando un comprador le pide algo a ATARIA, la asistente le recomienda 5 proveedores. Con un plan,
          tu empresa sube en esas recomendaciones y en el directorio, con la etiqueta{' '}
          <strong className="text-amber-300">«Destacado»</strong>. Solo aparecés cuando vendés lo que el
          comprador pide: un plan te da visibilidad, no te pone donde no corresponde.
        </p>
        {current ? (
          <p className="mt-5 inline-flex flex-wrap items-center gap-2 rounded-2xl bg-white/10 px-4 py-2 text-sm">
            Tu plan actual: <strong className="text-amber-300">{current.planName}</strong>
            <span className="text-white/60">· desde el {formatDate(current.startedAt)}</span>
          </p>
        ) : null}
      </section>

      {notice ? (
        <p className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</p>
      ) : null}
      {error ? (
        <p className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>
      ) : null}

      {loading && token ? (
        <div className="mt-8">
          <LoadingState label="Cargando planes..." />
        </div>
      ) : data ? (
        <>
          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {data.plans.map((plan) => {
              const isCurrent = current?.planId === plan.id;
              const isRecommended = plan.tier === RECOMMENDED_TIER;
              const isUpgrade = current ? plan.tier > current.tier : true;
              return (
                <article
                  key={plan.id}
                  className={`relative flex flex-col rounded-[22px] border bg-white p-6 shadow-[0_10px_30px_rgba(15,23,42,0.07)] ${
                    isCurrent
                      ? 'border-emerald-400 ring-2 ring-emerald-200'
                      : isRecommended
                        ? 'border-amber-400 ring-2 ring-amber-200'
                        : 'border-slate-300'
                  }`}
                >
                  {isCurrent ? (
                    <span className="absolute -top-3 left-6 rounded-full bg-emerald-500 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-white">
                      Tu plan
                    </span>
                  ) : isRecommended ? (
                    <span className="absolute -top-3 left-6 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-amber-950">
                      El más elegido
                    </span>
                  ) : null}
                  <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-slate-500">{plan.name}</p>
                  <p className="mt-1 text-[15px] font-medium text-slate-700">{plan.tagline}</p>
                  <p className="mt-5 flex items-baseline gap-1">
                    <span className="text-[38px] font-bold tracking-[-0.03em] text-slate-950">
                      {formatPrice(plan.priceMonthly, plan.currency)}
                    </span>
                    <span className="text-sm text-slate-500">{plan.currency} / mes</span>
                  </p>
                  <ul className="mt-5 flex-1 space-y-2.5 text-sm text-slate-700">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex gap-2">
                        <span aria-hidden="true" className="mt-0.5 text-emerald-600">✓</span>
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6">
                    {isCurrent ? (
                      canManage ? (
                        <button
                          className="h-11 w-full rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
                          disabled={busyPlanId !== null}
                          onClick={() => void cancel()}
                          type="button"
                        >
                          {busyPlanId === 'cancel' ? 'Cancelando...' : 'Cancelar plan'}
                        </button>
                      ) : (
                        <p className="text-center text-sm font-semibold text-emerald-700">Tu empresa ya tiene este plan</p>
                      )
                    ) : canManage ? (
                      confirmPlanId === plan.id ? (
                        <div className="space-y-2">
                          <p className="text-xs text-slate-600">
                            Se suma {formatPrice(plan.priceMonthly, plan.currency)} {plan.currency} a tu liquidación
                            mensual de ATAR{current ? ` (reemplaza a ${current.planName})` : ''}.
                          </p>
                          <div className="flex gap-2">
                            <button
                              className="h-11 flex-1 rounded-xl bg-slate-950 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                              disabled={busyPlanId !== null}
                              onClick={() => void subscribe(plan.id)}
                              type="button"
                            >
                              {busyPlanId === plan.id ? 'Contratando...' : 'Confirmar'}
                            </button>
                            <button
                              className="h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                              onClick={() => setConfirmPlanId(null)}
                              type="button"
                            >
                              Volver
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          className={`h-11 w-full rounded-xl text-sm font-bold transition ${
                            isRecommended
                              ? 'bg-amber-400 text-amber-950 hover:bg-amber-300'
                              : 'bg-slate-950 text-white hover:bg-slate-800'
                          }`}
                          onClick={() => setConfirmPlanId(plan.id)}
                          type="button"
                        >
                          {current ? (isUpgrade ? `Subir a ${plan.name}` : `Cambiar a ${plan.name}`) : `Quiero ${plan.name}`}
                        </button>
                      )
                    ) : (
                      <button
                        className="h-11 w-full rounded-xl border border-amber-400 bg-amber-50 text-sm font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
                        disabled={busyPlanId !== null}
                        onClick={() => void suggest(plan.id)}
                        type="button"
                      >
                        {busyPlanId === plan.id ? 'Avisando...' : 'Avisale a tu empresa'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <section className="mt-8 grid gap-4 rounded-[20px] border border-slate-300 bg-white p-6 text-sm text-slate-600 sm:grid-cols-3">
            <div>
              <p className="font-semibold text-slate-900">¿Cómo se cobra?</p>
              <p className="mt-1">
                Se suma como cargo fijo a tu liquidación mensual de ATAR y se paga por transferencia, como las
                comisiones. Se cobra el mes completo en que el plan estuvo activo.
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-900">¿Puedo cambiar o cancelar?</p>
              <p className="mt-1">
                Cuando quieras. Si cambiás de plan en el mes, se cobra el más alto que tuviste ese mes. Si cancelás,
                no se renueva.
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-900">¿Es justo con el comprador?</p>
              <p className="mt-1">
                Sí: como máximo {data.maxPromotedSlots} de las 5 recomendaciones son destacadas, siempre marcadas
                así, y solo si vendés lo que se pidió.
              </p>
            </div>
          </section>

          {canManage ? (
            <p className="mt-4 text-xs text-slate-500">
              Las liquidaciones están en{' '}
              <Link className="font-semibold text-slate-700 underline" href="/dashboard/proveedor/facturacion">
                Facturación
              </Link>
              .
            </p>
          ) : null}
        </>
      ) : null}
    </SupplierDashboardShell>
  );
}
