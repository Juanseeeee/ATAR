import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, TEXTOS } from '../config';
import { Destello, Reveal, Telefono, clamp, fontFamily, titular } from '../ui';

/** 16–20 s: el logo, la bajada y la landing real subiendo desde abajo. */
export function Logo() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 18, stiffness: 120, mass: 0.9 } });
  const rise = spring({ frame: frame - 48, fps, config: { damping: 200, mass: 1.2 } });
  const sweep = interpolate(frame, [6, 34], [-120, 220], clamp);
  return (
    <AbsoluteFill style={{ background: `linear-gradient(160deg, ${COLORS.azul} 0%, ${COLORS.azulOscuro} 100%)` }}>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 30%, rgba(255,255,255,0.16) 0%, transparent 55%)' }} />

      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 520 - rise * 260 }}>
        <div style={{ position: 'relative', width: 300, height: 277, transform: `scale(${0.5 + 0.5 * pop})`, opacity: Math.min(1, pop * 1.6), filter: `blur(${(1 - pop) * 16}px)`, overflow: 'hidden' }}>
          <Img src={staticFile('img/logoatarblanco.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          {/* Brillo que cruza el logo una vez. */}
          <div style={{ position: 'absolute', top: 0, bottom: 0, width: 90, left: `${sweep}%`, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)', transform: 'skewX(-20deg)', mixBlendMode: 'overlay' }} />
        </div>
        <Reveal delay={10} style={{ ...titular, fontSize: 168, letterSpacing: '0.04em', color: COLORS.blanco, marginTop: 36, textAlign: 'center' }}>
          {TEXTOS.logo.marca}
        </Reveal>
        <div style={{ marginTop: 34, textAlign: 'center' }}>
          {TEXTOS.logo.bajada.map((text, index) => (
            <Reveal key={text} delay={26 + index * 6} style={{ fontFamily, fontWeight: 600, fontSize: 58, lineHeight: 1.2, letterSpacing: '-0.02em', color: 'rgba(255,255,255,0.92)' }}>
              {text}
            </Reveal>
          ))}
        </div>
      </AbsoluteFill>

      {/* La landing real de ATAR, con un zoom lento. */}
      <AbsoluteFill style={{ alignItems: 'center', transform: `translateY(${1920 - rise * 830}px)` }}>
        <Telefono height={1700} panY={interpolate(frame, [48, durationInFrames], [0, -150], clamp)} src="screens/landing.png" style={{ transform: `scale(${interpolate(frame, [48, durationInFrames], [1, 1.06], clamp)})`, transformOrigin: '50% 0%' }} width={780} />
      </AbsoluteFill>
      <Destello at={0} fuerza={0.4} />
    </AbsoluteFill>
  );
}
