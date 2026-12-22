'use client';

import Image from 'next/image';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import AtariaCharacter, { type AtariaMood, type AtariaTone } from './ataria-character';

/**
 * Piezas del inicio con ATARIA, compartidas por el comprador (azul), el
 * vendedor (verde) y la empresa proveedora (violeta).
 *
 * El comprador no está dentro de `.theme-supplier`, así que su azul va
 * explícito; en ventas los acentos usan la escala `indigo`, que el tema corre
 * al verde o al violeta.
 */

export function accent(tone: AtariaTone) {
  return tone === 'blue'
    ? {
        text: 'text-[#1847ff]',
        bg: 'bg-[#1847ff]',
        bgHover: 'hover:bg-[#0f3ff5]',
        soft: 'bg-[#eef3ff] text-[#1847ff]',
        border: 'border-[#d7e0f5]',
        borderHover: 'hover:border-[#1f5bff]/50',
        shadow: 'shadow-[0_18px_40px_-16px_rgba(24,71,255,0.7)]',
        wave: '31 91 255',
      }
    : {
        text: 'text-indigo-600',
        bg: 'bg-indigo-600',
        bgHover: 'hover:bg-indigo-700',
        soft: 'bg-indigo-50 text-indigo-600',
        border: 'border-slate-200',
        borderHover: 'hover:border-indigo-300',
        shadow: 'shadow-[0_18px_40px_-16px_rgb(var(--accent-rgb)/0.7)]',
        wave: tone === 'green' ? '5 150 105' : '122 85 247',
      };
}

/** Logo de ATAR en el color del perfil, con el nombre al lado. */
export function AtarBrand({ tone }: { tone: AtariaTone }) {
  const src = tone === 'blue' ? '/logoatar.png' : `/logoatar-${tone}.png`;
  return (
    <span className="inline-flex items-center gap-3 sm:gap-4">
      <Image
        alt=""
        className="h-10 w-10 object-contain sm:h-16 sm:w-16 sm:[@media(max-height:960px)]:h-[52px] sm:[@media(max-height:960px)]:w-[52px]"
        height={64}
        priority
        src={src}
        width={64}
      />
      <span className="text-[33px] font-extrabold leading-none tracking-[-0.035em] text-slate-950 sm:text-[52px] sm:[@media(max-height:960px)]:text-[44px]">ATAR</span>
    </span>
  );
}

export type ShowcaseItem = {
  text: string;
  /** Número a la izquierda (resumen del vendedor); sin número va un tilde. */
  value?: number;
  /** Etiqueta corta para el celular. */
  short?: string;
  /** alert: algo para resolver (ámbar); good: buenas noticias (verde). */
  tone?: 'alert' | 'info' | 'good';
  /** Dato extra debajo ("3 sin actividad", "$ 1.200.000"). */
  detail?: string;
  onClick?: () => void;
};

/** Colores del número según lo que indica (con 0 queda gris). */
function valueTone(item: ShowcaseItem, soft: string) {
  if (!item.value) return 'bg-slate-100 text-slate-500';
  if (item.tone === 'alert') return 'bg-amber-100 text-amber-800';
  if (item.tone === 'good') return 'bg-emerald-100 text-emerald-800';
  return soft;
}

/** ATARIA grande a la izquierda; a la derecha, quién es y qué hace (o el resumen del día). */
export function AtariaShowcase({
  tone,
  mood,
  getLevel,
  badge,
  subtitle,
  items,
  tour,
}: {
  tone: AtariaTone;
  mood: AtariaMood;
  getLevel?: () => number | null;
  badge: string;
  subtitle: string;
  items: ShowcaseItem[];
  tour?: string;
}) {
  const a = accent(tone);
  const hasValues = items.some((item) => typeof item.value === 'number');
  return (
    <div className="flex w-full max-w-[880px] flex-col items-center gap-3 sm:flex-row sm:items-center sm:justify-center sm:gap-10" data-tour={tour}>
      <div className="flex w-full items-center gap-4 sm:w-auto sm:block">
        <div className="relative shrink-0">
          {/* Halo de luz detrás del personaje. */}
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-[46%] aspect-square w-[150%] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: `radial-gradient(closest-side, rgb(${a.wave} / 0.16), rgb(${a.wave} / 0.06) 55%, transparent 72%)` }}
          />
          <span aria-hidden="true" className="absolute left-1/2 top-[46%] aspect-square w-[118%] -translate-x-1/2 -translate-y-1/2 rounded-full border" style={{ borderColor: `rgb(${a.wave} / 0.14)` }} />
          <AtariaCharacter className="relative w-[96px] sm:w-[220px] sm:[@media(max-height:960px)]:w-[170px]" decorative={false} getLevel={getLevel} mood={mood} tone={tone} />
        </div>
        {/* En el celular, el nombre va al lado del personaje. */}
        <div className="min-w-0 text-left sm:hidden">
          <p className="text-[34px] font-black italic leading-none tracking-[-0.04em] text-slate-950">
            ATAR<span className={a.text}>IA</span>
          </p>
          <p className="mt-1 text-[13px] leading-snug text-slate-700">{subtitle}</p>
        </div>
      </div>

      <div className="hidden min-w-0 text-left sm:block">
        <p className="text-[52px] font-black italic leading-none tracking-[-0.04em] text-slate-950 [@media(max-height:960px)]:text-[44px]">
          ATAR<span className={a.text}>IA</span>
        </p>
        <p className="mt-1.5 text-[17px] text-slate-700">{subtitle}</p>
        {/* Título discreto de la lista (qué hace ATARIA o el resumen del día). */}
        <p className={`mt-5 text-[11.5px] font-bold uppercase tracking-[0.14em] [@media(max-height:960px)]:mt-4 ${a.text}`}>{badge}</p>
        {hasValues ? (
          <p className="mt-1 text-[13px] text-slate-500">Tocá un botón y ATARIA te muestra el detalle.</p>
        ) : null}
        <ul className={`mt-2 ${hasValues ? 'grid max-w-[560px] grid-cols-2 gap-2' : 'space-y-2 [@media(max-height:960px)]:space-y-1.5'}`}>
          {items.map((item) => {
            const badgeClass = typeof item.value === 'number' ? valueTone(item, a.soft) : a.soft;
            const badge = (
              <span className={`flex h-9 min-w-9 shrink-0 items-center justify-center rounded-xl px-1.5 text-[16px] font-extrabold ${badgeClass}`}>
                {typeof item.value === 'number' ? (
                  item.value
                ) : (
                  <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
            );
            return (
              <li key={item.text}>
                {item.onClick ? (
                  <button
                    className={`group flex h-full w-full items-center gap-3 rounded-2xl border-2 bg-white px-3 py-2.5 text-left shadow-[0_6px_16px_-12px_rgba(15,23,42,0.45)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_22px_-12px_rgba(15,23,42,0.5)] ${item.value && item.tone === 'alert' ? 'border-amber-300 hover:border-amber-400' : `${a.border} ${a.borderHover}`}`}
                    onClick={item.onClick}
                    type="button"
                  >
                    {badge}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14.5px] font-semibold leading-snug text-slate-900">{item.text}</span>
                      {item.detail ? <span className="block text-[12.5px] leading-snug text-slate-500">{item.detail}</span> : null}
                    </span>
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition group-hover:translate-x-0.5 ${a.soft}`}>
                      <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} viewBox="0 0 24 24">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </span>
                  </button>
                ) : (
                  <span className="flex items-center gap-3">
                    {badge}
                    <span className="text-[15.5px] text-slate-800">{item.text}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Celular: el resumen del vendedor en una fila de números. */}
      {hasValues ? (
        <p className={`-mb-2 w-full text-left text-[11px] font-bold uppercase tracking-[0.14em] sm:hidden ${a.text}`}>{badge}</p>
      ) : null}
      {hasValues ? (
        <div className="grid w-full grid-cols-2 gap-2 sm:hidden">
          {items.map((item) => (
            <button
              className={`flex items-center gap-2 rounded-xl border-2 bg-white px-2 py-2 text-left shadow-[0_6px_14px_-10px_rgba(15,23,42,0.45)] transition active:scale-[0.98] ${item.value && item.tone === 'alert' ? 'border-amber-300' : a.border}`}
              key={item.text}
              onClick={item.onClick}
              type="button"
            >
              <span className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg px-1 text-[16px] font-extrabold ${valueTone(item, a.soft)}`}>{item.value ?? 0}</span>
              <span className="min-w-0 flex-1 text-[12.5px] font-semibold leading-tight text-slate-800">{item.short ?? item.text}</span>
              <span aria-hidden="true" className={`text-[15px] font-bold ${a.text}`}>›</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const EXAMPLE_ICONS = {
  roll: (
    <>
      <path d="M7.5 9.5 15 3.8a4 4 0 0 1 5.2 5.9L13 16.5" />
      <circle cx="7.5" cy="15.5" r="5" />
      <circle cx="7.5" cy="15.5" r="1.8" />
    </>
  ),
  layers: <path d="M12 3 3 8l9 5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5" />,
  bag: (
    <>
      <path d="M5 8h14l-1 13H6z" />
      <path d="M9 10V6a3 3 0 0 1 6 0v4" />
    </>
  ),
  file: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  chat: <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />,
  tag: (
    <>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <path d="M7.5 7.5h.01" />
    </>
  ),
};

export type ExampleItem = { label: string; text: string; icon: keyof typeof EXAMPLE_ICONS };

/** "O probá con un ejemplo": tres pedidos listos para mandar (solo en pantallas grandes). */
export function ExampleCards({ tone, examples, onPick, disabled }: { tone: AtariaTone; examples: ExampleItem[]; onPick: (text: string) => void; disabled?: boolean }) {
  const a = accent(tone);
  return (
    <div className="hidden w-full max-w-[1065px] sm:block">
      <div className="flex items-center gap-4">
        <span className="h-px flex-1 bg-slate-300/70" />
        <p className="text-[16px] font-bold text-slate-800">O probá con un ejemplo</p>
        <span className="h-px flex-1 bg-slate-300/70" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-4">
        {examples.map((example) => (
          <button
            className={`group flex items-center gap-3.5 rounded-2xl border bg-white px-5 py-3.5 text-left shadow-[0_8px_24px_-16px_rgba(15,23,42,0.35)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:hover:translate-y-0 ${a.border} ${a.borderHover}`}
            disabled={disabled}
            key={example.text}
            onClick={() => onPick(example.text)}
            type="button"
          >
            <span className={a.text}>
              <svg aria-hidden="true" className="h-7 w-7 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} viewBox="0 0 24 24">
                {EXAMPLE_ICONS[example.icon]}
              </svg>
            </span>
            <span className="min-w-0 flex-1 text-[14.5px] font-medium leading-snug text-slate-900">{example.label}</span>
            <span className={`transition group-hover:translate-x-0.5 ${a.text}`}><svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg></span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Ondas suaves del fondo, en el color del perfil. */
export function HomeWaves({ tone }: { tone: AtariaTone }) {
  const rgb = accent(tone).wave;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <svg className="absolute bottom-0 left-0 h-[70%] w-full" preserveAspectRatio="none" viewBox="0 0 1440 600">
        <path d="M0 330 C 260 250, 420 300, 620 420 S 1040 600, 1440 520 L1440 600 L0 600Z" fill={`rgb(${rgb} / 0.05)`} />
        <path d="M0 420 C 300 330, 520 380, 760 470 S 1180 560, 1440 430 L1440 600 L0 600Z" fill={`rgb(${rgb} / 0.05)`} />
        <path d="M900 600 C 1060 470, 1220 300, 1440 260 L1440 600Z" fill={`rgb(${rgb} / 0.07)`} />
      </svg>
    </div>
  );
}



const ARROW_ICON = (
  <svg aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} viewBox="0 0 24 24">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/** Colores de las tarjetas grandes de cada perfil. */
const CARD_PALETTE: Record<
  AtariaTone,
  { talk: string; tile: string; arrow: string; barTop: string; barBottom: string; shadow: string; write: string; ring: string; ink: string; soft: string; lines: string; base: string }
> = {
  blue: {
    talk: 'linear-gradient(135deg,#2a5cf6 0%,#1c45dc 45%,#1534a8 100%)',
    tile: 'linear-gradient(160deg,#5a8dff 0%,#2f63f2 100%)',
    arrow: '#2f6bff',
    barTop: '#8fb4ff',
    barBottom: '#5b8cff',
    shadow: '0 22px 44px -18px rgba(21,52,168,0.75)',
    write: 'linear-gradient(135deg,#ffffff 0%,#f5f8ff 55%,#e9efff 100%)',
    ring: '#dbe4fb',
    ink: '#1847ff',
    soft: '#e9efff',
    lines: '#dbe4fb',
    base: 'rgba(227,234,255,0.8)',
  },
  green: {
    talk: 'linear-gradient(135deg,#13a877 0%,#0b815b 45%,#065f46 100%)',
    tile: 'linear-gradient(160deg,#3fcf9c 0%,#0f936a 100%)',
    arrow: '#12a676',
    barTop: '#9af2cf',
    barBottom: '#3fcf9a',
    shadow: '0 22px 44px -18px rgba(6,95,70,0.7)',
    write: 'linear-gradient(135deg,#ffffff 0%,#f3fbf7 55%,#e2f5ec 100%)',
    ring: '#cfeadd',
    ink: '#047857',
    soft: '#e2f5ec',
    lines: '#cfeadd',
    base: 'rgba(214,240,228,0.85)',
  },
  violet: {
    talk: 'linear-gradient(135deg,#8a68ff 0%,#6a42ee 45%,#4b2bc0 100%)',
    tile: 'linear-gradient(160deg,#a58cff 0%,#6c48f0 100%)',
    arrow: '#7f5cff',
    barTop: '#d3c6ff',
    barBottom: '#9f86ff',
    shadow: '0 22px 44px -18px rgba(75,43,192,0.7)',
    write: 'linear-gradient(135deg,#ffffff 0%,#f8f5ff 55%,#ece6ff 100%)',
    ring: '#e1d9fb',
    ink: '#6440e8',
    soft: '#ece6ff',
    lines: '#e1d9fb',
    base: 'rgba(233,226,255,0.85)',
  },
};

/**
 * "Hablar con ATARIA": degradé profundo del color del perfil, micrófono en un
 * recuadro con volumen y una onda de audio al centro.
 */
export function ProfileTalkCard({ tone, onClick, disabled, title, text, icon }: { tone: AtariaTone; onClick: () => void; disabled?: boolean; title: string; text: string; icon: ReactNode }) {
  const c = CARD_PALETTE[tone];
  const gradientId = `talk-bars-${useId().replace(/:/g, '')}`;
  // Onda simétrica: más alta al centro, como una voz.
  const bars = Array.from({ length: 31 }, (_, index) => {
    const x = (index - 15) / 15;
    return Math.round(8 + 92 * Math.exp(-x * x * 3.2) * (0.75 + 0.25 * Math.cos(index * 1.7)));
  });
  return (
    <button
      className="group relative flex items-center gap-4 overflow-hidden rounded-[24px] px-4 py-3 text-left text-white ring-1 ring-white/15 transition hover:-translate-y-0.5 hover:brightness-110 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:brightness-100 sm:min-h-[118px] sm:gap-5 sm:p-5"
      disabled={disabled}
      onClick={onClick}
      style={{ background: c.talk, boxShadow: c.shadow }}
      type="button"
    >
      {/* Brillo suave arriba a la izquierda. */}
      <span aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
      <svg aria-hidden="true" className="pointer-events-none absolute bottom-0 left-[46%] h-[34px] w-[44%] opacity-80 sm:h-[54px]" preserveAspectRatio="none" viewBox="0 0 310 110">
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={c.barTop} stopOpacity="0.95" />
            <stop offset="100%" stopColor={c.barBottom} stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <ellipse cx="155" cy="104" fill={c.barBottom} opacity="0.25" rx="150" ry="10" />
        {bars.map((height, index) => (
          <rect fill={`url(#${gradientId})`} height={height} key={index} rx="2" width="4" x={8 + index * 9.6} y={108 - height} />
        ))}
      </svg>
      <span
        className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] shadow-[0_12px_24px_-10px_rgba(0,0,0,0.45)] ring-1 ring-white/25 sm:h-[72px] sm:w-[72px] sm:rounded-[20px]"
        style={{ background: c.tile }}
      >
        {icon}
      </span>
      <span className="relative z-10 min-w-0 flex-1">
        <span className="block text-[17px] font-bold tracking-[-0.01em] sm:text-[20px]">{title}</span>
        <span className="mt-0.5 block max-w-[196px] text-[13.5px] leading-snug text-white/85 sm:mt-1 sm:text-[15px]">{text}</span>
      </span>
      <span
        className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-[0_8px_20px_-6px_rgba(0,0,0,0.45)] ring-1 ring-white/20 transition group-hover:translate-x-0.5 sm:h-14 sm:w-14"
        style={{ background: c.arrow }}
      >
        {ARROW_ICON}
      </span>
    </button>
  );
}

/**
 * "Escribir…": tarjeta clara con el ícono en un recuadro blanco y hojas
 * (foto, PDF, imagen) de adorno, en el color del perfil.
 */
export function ProfileWriteCard({ tone, onClick, disabled, title, text, icon }: { tone: AtariaTone; onClick: () => void; disabled?: boolean; title: string; text: string; icon: ReactNode }) {
  const c = CARD_PALETTE[tone];
  return (
    <button
      className="group relative flex items-center gap-4 overflow-hidden rounded-[24px] border-2 px-4 py-3 text-left shadow-[0_22px_44px_-24px_rgba(15,23,42,0.35)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:hover:translate-y-0 sm:min-h-[118px] sm:gap-5 sm:p-5"
      disabled={disabled}
      onClick={onClick}
      style={{ background: c.write, borderColor: c.ink, boxShadow: '0 22px 44px -24px rgba(15,23,42,0.35)' }}
      type="button"
    >
      <DocsArt tone={tone} />
      <span
        className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-white shadow-[0_12px_24px_-12px_rgba(15,23,42,0.35)] sm:h-[72px] sm:w-[72px] sm:rounded-[20px]"
        style={{ color: c.ink, boxShadow: `0 12px 24px -12px rgba(15,23,42,0.35), 0 0 0 1px ${c.ring}` }}
      >
        {icon}
      </span>
      <span className="relative z-10 min-w-0 flex-1">
        <span className="block text-[17px] font-bold tracking-[-0.01em] text-slate-950 sm:text-[20px]">{title}</span>
        <span className="mt-0.5 block max-w-[215px] text-[13.5px] leading-snug text-slate-700 sm:mt-1 sm:text-[15px]">{text}</span>
      </span>
      <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition group-hover:translate-x-0.5 sm:h-14 sm:w-14" style={{ background: c.soft, color: c.ink }}>
        {ARROW_ICON}
      </span>
    </button>
  );
}

/** Hojas de adorno de "Escribir…": foto, PDF e imagen. */
function DocsArt({ tone }: { tone: AtariaTone }) {
  const c = CARD_PALETTE[tone];
  const sheet = 'absolute rounded-[10px] bg-white shadow-[0_10px_22px_-10px_rgba(15,23,42,0.35)]';
  const ring = { boxShadow: `0 10px 22px -10px rgba(15,23,42,0.35), 0 0 0 1px ${c.ring}` };
  const line = { background: c.lines };
  return (
    <span aria-hidden="true" className="pointer-events-none absolute bottom-0 right-[7%] hidden h-[96px] w-[190px] origin-bottom-right scale-[0.85] sm:block">
      <span className="absolute -right-24 bottom-0 h-10 w-[420px] rounded-[50%]" style={{ background: c.base }} />
      {/* Foto */}
      <span className={`${sheet} bottom-[-8px] left-0 flex h-[66px] w-[52px] -rotate-[10deg] flex-col gap-1 p-2`} style={ring}>
        <svg className="h-5 w-6" fill="none" stroke={c.ink} strokeOpacity="0.6" strokeWidth="1.8" viewBox="0 0 24 20">
          <rect height="16" rx="2" width="22" x="1" y="2" />
          <path d="M4 15l5-5 4 4 3-3 4 4" />
        </svg>
        <span className="h-1 w-8 rounded" style={line} />
        <span className="h-1 w-6 rounded" style={line} />
      </span>
      {/* PDF */}
      <span className={`${sheet} bottom-[-14px] left-[58px] flex h-[96px] w-[74px] rotate-[4deg] flex-col items-start gap-1.5 p-2.5 pt-3`} style={ring}>
        <span className="rounded-md px-1.5 py-0.5 text-[10px] font-extrabold italic text-white" style={{ background: c.ink }}>
          PDF
        </span>
        <span className="mt-1 h-1 w-12 rounded" style={line} />
        <span className="h-1 w-10 rounded" style={line} />
        <span className="h-1 w-11 rounded" style={line} />
      </span>
      {/* Imagen */}
      <span className={`${sheet} bottom-[-10px] left-[138px] flex h-[62px] w-[52px] rotate-[14deg] items-center justify-center`} style={ring}>
        <svg className="h-7 w-7" fill="none" stroke={c.ink} strokeOpacity="0.6" strokeWidth="1.8" viewBox="0 0 24 24">
          <rect height="18" rx="2" width="20" x="2" y="3" />
          <circle cx="8" cy="9" r="1.6" />
          <path d="M3 18l6-6 4 4 3-3 5 5" />
        </svg>
      </span>
    </span>
  );
}

/**
 * Encaja el contenido en el alto disponible sin scroll: si no entra, lo
 * achica de manera uniforme (y lo centra). Mide el alto natural del contenido
 * y el del contenedor cada vez que cambia la pantalla.
 */
export function FitToHeight({ children }: { children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const measure = () => {
      const available = outer.clientHeight;
      const natural = inner.offsetHeight;
      if (!available || !natural) return;
      setScale(Math.min(1, available / natural));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative h-full w-full" ref={outerRef}>
      <div
        className="absolute inset-x-0 top-1/2"
        ref={innerRef}
        style={{ transform: `translateY(-50%) scale(${scale})`, transformOrigin: 'center center' }}
      >
        {children}
      </div>
    </div>
  );
}
