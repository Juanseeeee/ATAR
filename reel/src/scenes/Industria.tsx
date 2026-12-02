import { AbsoluteFill, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FOTOS_INDUSTRIA, TEXTOS } from '../config';
import { Destello, Foto, Reveal, clamp, titular } from '../ui';

/** 0–4 s: fotos de la industria con cortes secos y el titular de escala. */
export function Industria() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const each = Math.floor(durationInFrames / FOTOS_INDUSTRIA.length);
  const line = interpolate(frame, [10, 40], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: COLORS.noche }}>
      {FOTOS_INDUSTRIA.map((src, index) => (
        <Sequence key={src} durationInFrames={each} from={index * each}>
          <Foto drift={index % 2 ? -50 : 50} src={src} zoom={[1.1, 1.26]} />
          <Destello fuerza={index === 0 ? 0 : 0.28} />
        </Sequence>
      ))}
      {/* Etalonaje: oscurece y lleva la foto al azul de marca. */}
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(4,6,11,0.72) 0%, rgba(4,6,11,0.18) 30%, rgba(4,6,11,0.5) 55%, rgba(4,6,11,0.96) 100%)' }} />
      <AbsoluteFill style={{ background: COLORS.azulOscuro, mixBlendMode: 'soft-light', opacity: 0.75 }} />

      <AbsoluteFill style={{ justifyContent: 'flex-end', padding: '0 70px 430px' }}>
        <div style={{ width: 150 * line, height: 8, background: COLORS.azulElectrico, marginBottom: 36 }} />
        {TEXTOS.industria.lineas.map((text, index) => (
          <Reveal key={text} delay={8 + index * 6} style={{ ...titular, fontSize: 112, color: COLORS.blanco }}>
            {text}
          </Reveal>
        ))}
        <Reveal delay={44} style={{ ...titular, fontSize: 128, color: COLORS.azulElectrico, marginTop: 14 }}>
          {TEXTOS.industria.remate}
        </Reveal>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
