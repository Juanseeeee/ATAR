import { loadFont } from '@remotion/google-fonts/Inter';
import type { CSSProperties, ReactNode } from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export const { fontFamily } = loadFont('normal', { weights: ['500', '600', '700', '800', '900'], subsets: ['latin'] });

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Titular: Inter extra negrita, apretada. */
export const titular: CSSProperties = {
  fontFamily,
  fontWeight: 900,
  letterSpacing: '-0.022em',
  lineHeight: 0.98,
  textTransform: 'uppercase',
};

/** Línea que sube desde atrás de una máscara. */
export function Reveal({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 200, mass: 0.7 } });
  return (
    <div style={{ overflow: 'hidden', paddingBottom: '0.1em', marginBottom: '-0.1em' }}>
      <div style={{ transform: `translateY(${(1 - s) * 112}%)`, ...style }}>{children}</div>
    </div>
  );
}

/** Foto a pantalla completa con zoom lento. */
export function Foto({ src, zoom = [1.08, 1.2], position = '50% 50%', drift = 0 }: { src: string; zoom?: [number, number]; position?: string; drift?: number }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const scale = interpolate(frame, [0, durationInFrames], zoom);
  const x = interpolate(frame, [0, durationInFrames], [0, drift]);
  return (
    <Img
      src={staticFile(src)}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: position, transform: `translateX(${x}px) scale(${scale})`, filter: 'saturate(0.82) contrast(1.12)' }}
    />
  );
}

/** Destello blanco de un par de cuadros, para los cortes y golpes. */
export function Destello({ at = 0, fuerza = 0.5 }: { at?: number; fuerza?: number }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [at, at + 1, at + 6], [0, fuerza, 0], clamp);
  return <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity, pointerEvents: 'none' }} />;
}

/** Marco de teléfono con una captura real de ATAR adentro. */
export function Telefono({ src, width, height, panY = 0, children, style }: { src: string; width: number; height: number; panY?: number; children?: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ width, height, borderRadius: 64, background: '#0b1530', padding: 12, boxShadow: '0 50px 120px rgba(4,10,40,0.45)', ...style }}>
      <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 52, overflow: 'hidden', background: '#e9edf5' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', transform: `translateY(${panY}px)` }}>
          <Img src={staticFile(src)} style={{ width: '100%', display: 'block' }} />
          {children}
        </div>
      </div>
    </div>
  );
}
