'use client';

import { useEffect, useId, useRef } from 'react';

/**
 * ATARIA animada.
 *
 * El personaje se arma con tres capas sobre la ilustración original:
 *  - `ataria-body.webp`: cabeza y cuerpo, con la pantalla de la cara vacía.
 *  - `ataria-antenna.webp`: la antena, aparte para que se mueva y brille.
 *  - un SVG con los ojos y la boca, que cambian según el estado.
 *
 * Los estados los decide el asistente con lo que pasa de verdad (grabando,
 * esperando la respuesta, reproduciendo la voz, pedido enviado o error).
 * La boca y las ondas se mueven con el volumen real que entrega `getLevel`
 * (micrófono o respuesta); si no hay medidor, la boca usa un ritmo de habla
 * propio. Todo corre en un solo requestAnimationFrame que escribe variables
 * CSS y atributos del SVG, sin re-render de React.
 */

export type AtariaMood = 'idle' | 'listening' | 'thinking' | 'speaking' | 'success' | 'error';
/** Color de cada perfil: azul el comprador, verde el vendedor, violeta la empresa proveedora. */
export type AtariaTone = 'blue' | 'green' | 'violet';

const TONES: Record<AtariaTone, { suffix: string; glow: string; ring: string; ring2: string; glowRgb: string }> = {
  blue: { suffix: '', glow: '#5fe3ff', ring: 'rgba(31,91,255,0.35)', ring2: 'rgba(95,227,255,0.35)', glowRgb: '80 170 255' },
  green: { suffix: '-green', glow: '#6cf2c4', ring: 'rgba(5,150,105,0.35)', ring2: 'rgba(108,242,196,0.4)', glowRgb: '40 200 140' },
  violet: { suffix: '-violet', glow: '#c9b8ff', ring: 'rgba(122,85,247,0.35)', ring2: 'rgba(201,184,255,0.45)', glowRgb: '150 120 255' },
};

/** Medidas de la ilustración (las coordenadas del SVG usan las mismas). */
const VIEW_W = 427;
const VIEW_H = 525;

export default function AtariaCharacter({
  mood,
  getLevel,
  className = 'w-32',
  decorative = true,
  tone = 'blue',
}: {
  mood: AtariaMood;
  tone?: AtariaTone;
  /** Volumen actual (0 a 1) o null si no hay medidor de audio. */
  getLevel?: () => number | null;
  /** Tamaño: el ancho manda, el alto sale de la proporción. */
  className?: string;
  decorative?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mouthRef = useRef<SVGEllipseElement>(null);
  const getLevelRef = useRef(getLevel);
  const glowId = `ataria-glow-${useId().replace(/:/g, '')}`;
  const palette = TONES[tone];

  useEffect(() => {
    getLevelRef.current = getLevel;
  }, [getLevel]);

  // Volumen → boca y ondas. Sólo corre mientras escucha o habla.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (mood !== 'listening' && mood !== 'speaking') {
      root.style.setProperty('--ataria-level', '0');
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let smooth = 0;
    let last = 0;
    const start = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // Con movimiento reducido alcanza con ~15 cuadros por segundo.
      if (reduced && now - last < 66) return;
      last = now;
      const measured = getLevelRef.current?.() ?? null;
      let target: number;
      if (measured !== null) {
        target = measured;
      } else if (mood === 'speaking') {
        // Sin acceso al audio: sílabas a ritmo irregular, con pausas cortas.
        const t = (now - start) / 1000;
        const syllable = Math.max(0, Math.sin(t * 11.3) * 0.55 + Math.sin(t * 4.1 + 1.3) * 0.35 + Math.sin(t * 23.7) * 0.18);
        const phrase = Math.sin(t * 1.7) > -0.75 ? 1 : 0.15;
        target = Math.min(1, syllable * phrase);
      } else {
        target = 0;
      }
      // Sube rápido y baja más despacio, como una boca de verdad.
      smooth += (target - smooth) * (target > smooth ? 0.55 : 0.22);
      root.style.setProperty('--ataria-level', smooth.toFixed(3));
      const mouth = mouthRef.current;
      if (mouth && mood === 'speaking') {
        mouth.setAttribute('ry', (2.5 + smooth * 15).toFixed(2));
        mouth.setAttribute('rx', (19 - smooth * 5).toFixed(2));
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [mood]);

  return (
    <div
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : 'ATARIA'}
      className={`ataria relative shrink-0 select-none ${className}`}
      data-mood={mood}
      ref={rootRef}
      role={decorative ? undefined : 'img'}
      style={
        {
          aspectRatio: `${VIEW_W} / ${VIEW_H}`,
          '--ataria-ring': palette.ring,
          '--ataria-ring-2': palette.ring2,
          '--ataria-glow-rgb': palette.glowRgb,
        } as React.CSSProperties
      }
    >
      {/* Sombra en el piso: se achica cuando el personaje sube. */}
      <span className="ataria-shadow" />

      {/* Ondas de sonido alrededor de la cabeza (escuchando y hablando). */}
      <span className="ataria-wave ataria-wave-1" />
      <span className="ataria-wave ataria-wave-2" />

      <div className="ataria-float absolute inset-0">
        <div className="ataria-motion absolute inset-0">
          {/* Giro 3D de a ratos hacia los costados (todo el personaje). */}
          <div className="ataria-turn absolute inset-0">
          <div className="ataria-antenna absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" className="absolute inset-0 h-full w-full" draggable={false} src={`/ataria/ataria-antenna${palette.suffix}.webp`} />
            <span className="ataria-antenna-glow" />
          </div>
          {/* Brazo derecho aparte: el que saluda. Va detrás del torso para que el hombro no se note. */}
          <div className="ataria-arm absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" className="absolute inset-0 h-full w-full" draggable={false} src="/ataria/ataria-arm.webp" />
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="" className="absolute inset-0 h-full w-full" draggable={false} src={`/ataria/ataria-torso${palette.suffix}.webp`} />

          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
            <defs>
              <filter height="200%" id={glowId} width="200%" x="-50%" y="-50%">
                <feGaussianBlur in="SourceGraphic" result="blur" stdDeviation="4" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {/* La cara se corre hacia el lado al que gira, para dar volumen. */}
            <g className="ataria-face" fill="none" filter={`url(#${glowId})`} stroke={palette.glow} strokeLinecap="round" strokeWidth="8.5">
              <Face glow={palette.glow} mood={mood} mouthRef={mouthRef} />
            </g>
          </svg>
          </div>

          {mood === 'error' ? <span className="ataria-alert">!</span> : null}
        </div>
      </div>
    </div>
  );
}

/** Ojos y boca de cada estado, en coordenadas de la ilustración. */
function Face({ mood, mouthRef, glow }: { mood: AtariaMood; mouthRef: React.RefObject<SVGEllipseElement | null>; glow: string }) {
  // Ojos felices (arcos), como en la ilustración original.
  const happyEyes = (
    <g className="ataria-eyes">
      <path d="M137 245 Q165 197 193 245" />
      <path d="M241 245 Q269 197 297 245" />
    </g>
  );
  // Ojos abiertos (atención): óvalos llenos.
  const openEyes = (scale = 1) => (
    <g className="ataria-eyes" fill={glow} stroke="none">
      <ellipse cx="165" cy="236" rx={11 * scale} ry={15 * scale} />
      <ellipse cx="269" cy="236" rx={11 * scale} ry={15 * scale} />
    </g>
  );

  switch (mood) {
    case 'listening':
      return (
        <>
          {openEyes(1.08)}
          <path d="M199 289 Q217 301 235 289" />
        </>
      );
    case 'thinking':
      return (
        <>
          <g className="ataria-eyes-look">{openEyes(0.92)}</g>
          <path d="M203 293 L231 293" />
        </>
      );
    case 'speaking':
      return (
        <>
          {happyEyes}
          <ellipse cx="217" cy="290" fill={glow} ref={mouthRef} rx="19" ry="3" stroke="none" />
        </>
      );
    case 'success':
      return (
        <>
          {happyEyes}
          <path d="M183 275 Q217 327 251 275" />
        </>
      );
    case 'error':
      return (
        <>
          {openEyes(0.82)}
          <path d="M200 294 Q208 288 217 294 T234 294" />
        </>
      );
    default:
      return (
        <>
          {happyEyes}
          <path d="M186 276 Q217 324 248 276" />
        </>
      );
  }
}
