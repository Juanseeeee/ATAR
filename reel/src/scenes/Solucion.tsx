import { AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, TEXTOS } from '../config';
import { Reveal, Telefono, clamp, fontFamily, titular } from '../ui';

const PHONE_W = 840;
const K = (PHONE_W - 24) / 390; // px del reel por px de la captura (390 de ancho)

/** Qué se resalta en cada pantalla (en px de la captura) y cuánto se desplaza. */
const FOCOS = [
  { x: 14, y: 56, w: 346, h: 52, pan: -410 }, // buscador, y baja a Categorías
  { x: 16, y: 266, w: 358, h: 220, pan: -60 }, // primer proveedor
  { x: 30, y: 613, w: 316, h: 40, pan: -40 }, // "Comparar propuestas"
];

function Paso({ index }: { index: number }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const paso = TEXTOS.solucion[index];
  const foco = FOCOS[index];
  const enter = spring({ frame, fps, config: { damping: 200, mass: 0.8 } });
  const exit = interpolate(frame, [durationInFrames - 7, durationInFrames], [0, 1], clamp);
  const ring = spring({ frame: frame - 16, fps, config: { damping: 12, stiffness: 160 } });
  const ringOut = interpolate(frame, [34, 42], [1, 0], clamp);
  const pan = interpolate(frame, [36, durationInFrames], [0, foco.pan * K], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });
  return (
    <AbsoluteFill style={{ opacity: 1 - exit, transform: `translateX(${-exit * 160}px)` }}>
      <div style={{ position: 'absolute', left: 70, top: 250, right: 40 }}>
        <div style={{ fontFamily, fontWeight: 800, fontSize: 40, color: COLORS.gris, letterSpacing: '0.2em', opacity: enter }}>0{index + 1} / 03</div>
        <Reveal delay={2} style={{ ...titular, fontSize: 158, color: COLORS.azul, marginTop: 10 }}>
          {paso.palabra}
        </Reveal>
        <Reveal delay={10} style={{ fontFamily, fontWeight: 600, fontSize: 40, color: '#334155', marginTop: 22, letterSpacing: '-0.01em' }}>
          {paso.detalle}
        </Reveal>
      </div>
      <div style={{ position: 'absolute', left: (1080 - PHONE_W) / 2, top: 700, transform: `translateX(${(1 - enter) * 700}px) scale(${interpolate(frame, [0, durationInFrames], [1, 1.035])})`, transformOrigin: '50% 0%' }}>
        <Telefono height={1500} panY={pan} src={paso.pantalla} width={PHONE_W}>
          {/* Aro que marca dónde se toca, como una microinteracción. */}
          <div style={{ position: 'absolute', left: foco.x * K - 8, top: foco.y * K - 8, width: foco.w * K + 16, height: foco.h * K + 16, borderRadius: 26, border: `8px solid ${COLORS.azul}`, boxShadow: '0 0 0 10px rgba(24,71,255,0.25)', opacity: Math.min(1, ring) * ringOut, transform: `scale(${1.12 - 0.12 * ring})` }} />
        </Telefono>
      </div>
    </AbsoluteFill>
  );
}

/** 20–26 s: tres acciones, limpias y ordenadas, sobre pantallas reales. */
export function Solucion() {
  const { durationInFrames } = useVideoConfig();
  const each = Math.floor(durationInFrames / TEXTOS.solucion.length);
  return (
    <AbsoluteFill style={{ background: COLORS.grisClaro }}>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 80% 0%, rgba(24,71,255,0.14) 0%, transparent 45%)' }} />
      {TEXTOS.solucion.map((paso, index) => (
        <Sequence key={paso.palabra} durationInFrames={each} from={index * each}>
          <Paso index={index} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
