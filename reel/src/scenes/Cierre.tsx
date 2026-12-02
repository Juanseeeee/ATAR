import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FOTO_CIERRE, TEXTOS } from '../config';
import { Destello, Foto, Reveal, clamp, fontFamily, titular } from '../ui';

/** 26–30 s: foto industrial, lema y cierre limpio con el logo. */
export function Cierre() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const pop = spring({ frame: frame - 4, fps, config: { damping: 200, mass: 0.9 } });
  const swap = 62; // cuadro en que el lema deja lugar a la bajada
  const lemaOut = interpolate(frame, [swap - 8, swap], [1, 0], clamp);
  const solid = interpolate(frame, [swap, swap + 22], [0, 1], clamp);
  const settle = interpolate(frame, [swap, durationInFrames], [1, 1.06], clamp);
  return (
    <AbsoluteFill style={{ background: COLORS.azulOscuro }}>
      <Foto position="50% 50%" src={FOTO_CIERRE} zoom={[1.1, 1.24]} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(6,12,40,0.86) 0%, rgba(6,12,40,0.45) 45%, rgba(6,12,40,0.92) 100%)' }} />
      {/* Hacia el final la foto se funde al azul de marca: queda solo el logo. */}
      <AbsoluteFill style={{ background: `linear-gradient(160deg, ${COLORS.azul} 0%, ${COLORS.azulOscuro} 100%)`, opacity: solid }} />

      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 430, transform: `scale(${settle})` }}>
        <Img src={staticFile('img/logoatarblanco.png')} style={{ width: 230, height: 212, objectFit: 'contain', opacity: pop, transform: `scale(${0.7 + 0.3 * pop})` }} />
        <Reveal delay={8} style={{ ...titular, fontSize: 140, letterSpacing: '0.04em', color: COLORS.blanco, marginTop: 26 }}>
          {TEXTOS.cierre.marca}
        </Reveal>
      </AbsoluteFill>

      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingTop: 520, opacity: lemaOut }}>
        {TEXTOS.cierre.lema.map((text, index) => (
          <Reveal key={text} delay={18 + index * 8} style={{ ...titular, textTransform: 'none', fontSize: 104, color: index === 1 ? COLORS.blanco : 'rgba(255,255,255,0.86)' }}>
            {text}
          </Reveal>
        ))}
      </AbsoluteFill>

      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingTop: 520 }}>
        {TEXTOS.cierre.bajada.map((text, index) => (
          <Reveal key={text} delay={swap + 2 + index * 6} style={{ fontFamily, fontWeight: 600, fontSize: 60, lineHeight: 1.2, letterSpacing: '-0.02em', color: COLORS.blanco }}>
            {text}
          </Reveal>
        ))}
      </AbsoluteFill>
      <Destello at={0} fuerza={0.35} />
    </AbsoluteFill>
  );
}
