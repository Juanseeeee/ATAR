'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { OrderStep } from '@/lib/order-flow';

const TONES = {
  action: {
    box: 'border-amber-300 bg-amber-50',
    dot: 'bg-amber-500',
    title: 'text-amber-900',
    text: 'text-amber-800',
    button: 'bg-amber-500 text-white hover:bg-amber-600',
  },
  waiting: {
    box: 'border-indigo-200 bg-indigo-50',
    dot: 'bg-indigo-500',
    title: 'text-indigo-950',
    text: 'text-indigo-800',
    button: 'bg-indigo-600 text-white hover:bg-indigo-500',
  },
  done: {
    box: 'border-emerald-200 bg-emerald-50',
    dot: 'bg-emerald-500',
    title: 'text-emerald-900',
    text: 'text-emerald-800',
    button: 'bg-emerald-600 text-white hover:bg-emerald-500',
  },
} as const;

/**
 * El "próximo paso" de una compra, en el detalle del pedido. `action`
 * reemplaza al link del paso cuando la acción se hace en la misma pantalla.
 */
export function OrderStepCard({
  step,
  action,
  className = '',
}: {
  step: OrderStep;
  action?: ReactNode;
  className?: string;
}) {
  const tone = TONES[step.tone];
  return (
    <div className={`flex flex-col gap-3 rounded-2xl border px-4 py-3.5 sm:flex-row sm:items-center ${tone.box} ${className}`}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot} ${step.tone === 'action' ? 'animate-pulse' : ''}`} />
        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-[0.12em] ${tone.text}`}>
            {step.tone === 'action' ? 'Te toca' : step.tone === 'done' ? 'Listo' : 'Próximo paso'}
          </p>
          <p className={`text-[15px] font-bold leading-snug ${tone.title}`}>{step.title}</p>
          <p className={`mt-0.5 text-[13px] leading-5 ${tone.text}`}>{step.text}</p>
        </div>
      </div>
      {action ??
        (step.cta ? (
          <Link
            className={`inline-flex h-10 shrink-0 items-center justify-center rounded-xl px-4 text-[13px] font-semibold transition ${tone.button}`}
            href={step.cta.href}
          >
            {step.cta.label}
          </Link>
        ) : null)}
    </div>
  );
}

/**
 * Franja de alertas arriba de cada pantalla: lo pendiente para terminar las
 * compras en curso. Muestra hasta dos y resume el resto.
 */
export function OrderAlertsStrip({ steps, className = '' }: { steps: Array<{ key: string; step: OrderStep }>; className?: string }) {
  const alerts = steps.filter((item) => item.step.alert);
  if (alerts.length === 0) return null;
  const sorted = [...alerts].sort((left, right) => Number(right.step.tone === 'action') - Number(left.step.tone === 'action'));
  const visible = sorted.slice(0, 2);
  const rest = sorted.length - visible.length;
  return (
    <div className={`space-y-2 ${className}`}>
      {visible.map(({ key, step }) => {
        const tone = TONES[step.tone];
        return (
          <div key={key} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3.5 py-2.5 ${tone.box}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot} ${step.tone === 'action' ? 'animate-pulse' : ''}`} />
            <p className="min-w-0 flex-1 text-[13px] leading-5">
              <span className={`font-bold ${tone.title}`}>{step.title}.</span>{' '}
              <span className={tone.text}>{step.text}</span>
            </p>
            {step.cta ? (
              <Link
                className={`inline-flex h-8 shrink-0 items-center rounded-lg px-3 text-[12.5px] font-semibold transition ${tone.button}`}
                href={step.cta.href}
              >
                {step.cta.label}
              </Link>
            ) : null}
          </div>
        );
      })}
      {rest > 0 ? <p className="px-1 text-[12px] font-medium text-slate-500">Y {rest} {rest === 1 ? 'pendiente más' : 'pendientes más'}.</p> : null}
    </div>
  );
}
