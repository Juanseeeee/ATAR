import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, TEXTOS } from '../config';
import { Destello, clamp, titular } from '../ui';

/** 10–13 s: pantalla oscura y dos golpes de texto enorme. */
export function Resumen() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const half = Math.floor(durationInFrames / 2);
  const second = frame >= half;
  const local = second ? frame - half : frame;
  const punch = spring({ frame: local, fps, config: { damping: 16, stiffness: 240, mass: 0.6 } });
  const drift = interpolate(local, [0, half], [1, 1.05], clamp);
  const lines = second ? TEXTOS.resumen.b : TEXTOS.resumen.a;
  return (
    <AbsoluteFill style={{ background: COLORS.noche, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ transform: `scale(${(1.5 - 0.5 * punch) * drift})`, opacity: Math.min(1, punch * 2), textAlign: 'center' }}>
        {lines.map((text, index) => {
          const small = index === 0;
          return (
            <div key={text} style={{ ...titular, fontSize: small ? 84 : second ? 132 : 208, color: small ? COLORS.gris : COLORS.blanco, marginBottom: small ? 18 : 0 }}>
              {text}
            </div>
          );
        })}
      </div>
      <Destello at={0} fuerza={0.35} />
      <Destello at={half} fuerza={0.45} />
    </AbsoluteFill>
  );
}
