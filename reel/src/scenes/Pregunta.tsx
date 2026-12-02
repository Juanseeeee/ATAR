import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, TEXTOS } from '../config';
import { clamp, titular } from '../ui';

/** 13–16 s: la pregunta aparece despacio y el azul de ATAR sube desde abajo. */
export function Pregunta() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const glow = interpolate(frame, [0, durationInFrames - 16], [0, 1], clamp);
  // Al final, el azul se abre en círculo y ocupa la pantalla: de ahí sale el logo.
  const open = interpolate(frame, [durationInFrames - 16, durationInFrames], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: COLORS.noche }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 108%, rgba(24,71,255,${0.75 * glow}) 0%, rgba(24,71,255,${0.22 * glow}) ${30 + glow * 18}%, transparent ${55 + glow * 20}%)` }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: 1 - open * 1.4 }}>
        <div style={{ textAlign: 'center', transform: `scale(${interpolate(frame, [0, durationInFrames], [0.96, 1.04])})` }}>
          {TEXTOS.pregunta.map((text, index) => {
            const t = interpolate(frame, [4 + index * 9, 26 + index * 9], [0, 1], clamp);
            const last = index === TEXTOS.pregunta.length - 1;
            return (
              <div key={text} style={{ ...titular, fontSize: last ? 108 : 98, color: last ? COLORS.azulElectrico : COLORS.blanco, opacity: t, filter: `blur(${(1 - t) * 14}px)`, letterSpacing: `${-0.022 + (1 - t) * 0.06}em`, marginTop: last ? 10 : 0 }}>
                {text}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `linear-gradient(160deg, ${COLORS.azul} 0%, ${COLORS.azulOscuro} 100%)`, clipPath: `circle(${open * 130}% at 50% 100%)` }} />
    </AbsoluteFill>
  );
}
