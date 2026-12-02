import type { ReactNode } from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Destello, Reveal, clamp, fontFamily, titular } from '../ui';
import { BAJADA, C, FPS, MUSICA, S, type Chip as ChipData, type Variante } from './config';

/** Inicio por defecto de las grabaciones de la plataforma (se saltea la carga). */
const UI_INICIO = 66;
const CHIP_COLOR: Record<ChipData['etiqueta'], string> = { MAIL: '#2563eb', PDF: '#dc2626', TEL: '#111827', XLS: '#16a34a', COT: '#f59e0b' };

/* ------------------------------------------------------------- piezas */

/** Toma de video a pantalla completa con un empuje lento de cámara. */
function Toma({ src, zoom = [1.04, 1.14], filter = 'saturate(0.9) contrast(1.08)' }: { src: string; zoom?: [number, number]; filter?: string }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const scale = interpolate(frame, [0, durationInFrames], zoom);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <OffthreadVideo muted src={staticFile(src)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${scale})`, filter }} />
    </AbsoluteFill>
  );
}

/** Fundido a negro al principio y al final de una escena. */
function Fundido({ entrada = 8, salida = 8 }: { entrada?: number; salida?: number }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const o = Math.max(interpolate(frame, [0, entrada], [1, 0], clamp), interpolate(frame, [durationInFrames - salida, durationInFrames], [0, 1], clamp));
  return <AbsoluteFill style={{ background: '#000', opacity: o, pointerEvents: 'none' }} />;
}

const chip = { fontFamily, background: '#fff', borderRadius: 22, boxShadow: '0 24px 60px rgba(0,0,0,0.45)', color: '#0f172a', padding: '20px 26px' } as const;

function Chip({ etiqueta, texto, color }: { etiqueta: string; texto: string; color: string }) {
  return (
    <div style={{ ...chip, display: 'flex', alignItems: 'center', gap: 18, width: 470 }}>
      <div style={{ width: 70, height: 70, borderRadius: 16, background: color, color: '#fff', fontWeight: 900, fontSize: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{etiqueta}</div>
      <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.2 }}>{texto}</div>
    </div>
  );
}

/** Posiciones de los avisos del problema (a la derecha, se van acumulando). */
const CHIP_POS: { at: number; x: number; y: number; rot: number }[] = [
  { at: 20, x: 1290, y: 90, rot: 4 }, { at: 45, x: 1380, y: 330, rot: -5 }, { at: 95, x: 1240, y: 560, rot: 3 },
  { at: 120, x: 1350, y: 790, rot: -3 }, { at: 150, x: 1180, y: 200, rot: -6 }, { at: 200, x: 1300, y: 440, rot: 6 },
  { at: 225, x: 1160, y: 690, rot: -4 }, { at: 250, x: 1420, y: 120, rot: 5 }, { at: 270, x: 1250, y: 880, rot: 2 },
];

/** Marco de navegador con una grabación real de ATAR. */
function Navegador({ src, inicio = UI_INICIO, children }: { src: string; inicio?: number; children?: ReactNode }) {
  return (
    <div style={{ width: 1120, borderRadius: 18, overflow: 'hidden', background: '#fff', boxShadow: '0 50px 120px rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.25)' }}>
      <div style={{ height: 40, background: '#eef1f7', display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px' }}>
        {['#ff5f57', '#febc2e', '#28c840'].map((c) => <span key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c }} />)}
        <span style={{ marginLeft: 18, flex: 1, height: 24, borderRadius: 8, background: '#fff', fontFamily, fontSize: 14, color: '#64748b', display: 'flex', alignItems: 'center', paddingLeft: 12 }}>atar · plataforma</span>
      </div>
      <div style={{ position: 'relative', width: 1120, height: 700, overflow: 'hidden' }}>
        <OffthreadVideo muted src={staticFile(src)} startFrom={inicio} style={{ width: 1120, height: 700, objectFit: 'cover', objectPosition: 'top' }} />
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- escenas */

function Industria({ v }: { v: Variante }) {
  let from = 0;
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {v.apertura.tomas.map((toma) => {
        const seq = (
          <Sequence key={toma.src} durationInFrames={toma.dur} from={from}>
            <Toma src={toma.src} />
            <Destello fuerza={from === 0 ? 0 : 0.18} />
          </Sequence>
        );
        from += toma.dur;
        return seq;
      })}
      <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(4,6,11,0.85) 0%, rgba(4,6,11,0.35) 50%, rgba(4,6,11,0.15) 100%)' }} />
      <AbsoluteFill style={{ background: C.azulOscuro, mixBlendMode: 'soft-light', opacity: 0.55 }} />
      <AbsoluteFill style={{ justifyContent: 'flex-end', padding: '0 140px 150px' }}>
        <Reveal delay={18} style={{ ...titular, fontSize: v.apertura.lineas[0].length > 24 ? 96 : 120, color: C.blanco }}>{v.apertura.lineas[0]}</Reveal>
        <Reveal delay={130} style={{ ...titular, fontSize: v.apertura.lineas[1].length > 24 ? 96 : 120, color: C.azulElectrico }}>{v.apertura.lineas[1]}</Reveal>
      </AbsoluteFill>
      <Fundido entrada={18} salida={6} />
    </AbsoluteFill>
  );
}

function Problema({ v }: { v: Variante }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const each = Math.floor(durationInFrames / v.problema.length);
  const index = Math.min(v.problema.length - 1, Math.floor(frame / each));
  const local = frame - index * each;
  const slam = spring({ frame: local, fps, config: { damping: 15, stiffness: 200, mass: 0.6 } });
  const shake = interpolate(frame, [200, durationInFrames], [0, 8], clamp);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {v.problema.map((p, i) => (
        <Sequence key={p.src} durationInFrames={each} from={i * each}>
          <Toma filter="grayscale(0.85) contrast(1.15) brightness(0.75)" src={p.src} zoom={[1.08, 1.16]} />
          <Destello fuerza={0.25} />
        </Sequence>
      ))}
      <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.3) 100%)' }} />
      <AbsoluteFill style={{ transform: `translate(${Math.sin(frame * 1.7) * shake}px, ${Math.cos(frame * 2.1) * shake}px)` }}>
        {v.chips.slice(0, CHIP_POS.length).map((data, i) => {
          const c = CHIP_POS[i];
          const s = spring({ frame: frame - c.at, fps, config: { damping: 13, stiffness: 170, mass: 0.7 } });
          return (
            <div key={i} style={{ position: 'absolute', left: c.x, top: c.y - Math.max(0, frame - c.at) * 0.4, opacity: Math.min(1, s * 1.3), transform: `rotate(${c.rot}deg) scale(${0.6 + 0.4 * s})` }}>
              <Chip color={CHIP_COLOR[data.etiqueta]} etiqueta={data.etiqueta} texto={data.texto} />
            </div>
          );
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: 'center', padding: '0 140px' }}>
        <div style={{ borderLeft: `12px solid ${index === 2 ? '#ff4d4f' : C.azulElectrico}`, paddingLeft: 40, transform: `scale(${1.15 - 0.15 * slam})`, transformOrigin: 'left center', opacity: Math.min(1, slam * 1.5) }}>
          <div style={{ ...titular, textTransform: 'none', letterSpacing: '-0.03em', fontSize: 104, color: C.blanco, whiteSpace: 'pre-line', lineHeight: 1.02 }}>{v.problema[index].texto}</div>
        </div>
      </AbsoluteFill>
      <Fundido entrada={6} salida={14} />
    </AbsoluteFill>
  );
}

function Giro({ v }: { v: Variante }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const q = interpolate(frame, [8, 50], [0, 1], clamp);
  const open = interpolate(frame, [92, 118], [0, 1], { ...clamp, easing: (t) => t * t });
  const pop = spring({ frame: frame - 116, fps, config: { damping: 16, stiffness: 110, mass: 1 } });
  const sweep = interpolate(frame, [122, 152], [-120, 220], clamp);
  return (
    <AbsoluteFill style={{ background: C.noche }}>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: 1 - open }}>
        <div style={{ textAlign: 'center', filter: `blur(${(1 - q) * 14}px)`, opacity: q }}>
          <div style={{ ...titular, textTransform: 'none', letterSpacing: '-0.03em', fontSize: 92, color: C.blanco }}>{v.pregunta[0]}</div>
          <div style={{ ...titular, textTransform: 'none', letterSpacing: '-0.03em', fontSize: 92, color: C.azulElectrico }}>{v.pregunta[1]}</div>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `linear-gradient(150deg, ${C.azul} 0%, ${C.azulOscuro} 100%)`, clipPath: `circle(${open * 120}% at 50% 50%)` }} />
      {frame >= 116 ? (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ position: 'relative', width: 260, height: 240, overflow: 'hidden', transform: `scale(${0.6 + 0.4 * pop})`, opacity: Math.min(1, pop * 1.6) }}>
            <Img src={staticFile('img/logoatarblanco.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            <div style={{ position: 'absolute', top: 0, bottom: 0, width: 80, left: `${sweep}%`, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)', transform: 'skewX(-20deg)', mixBlendMode: 'overlay' }} />
          </div>
          <Reveal delay={128} style={{ ...titular, fontSize: 140, letterSpacing: '0.05em', color: C.blanco, marginTop: 24 }}>ATAR</Reveal>
          <Reveal delay={146} style={{ fontFamily, fontWeight: 600, fontSize: 46, color: 'rgba(255,255,255,0.92)', marginTop: 18 }}>{BAJADA}</Reveal>
        </AbsoluteFill>
      ) : null}
      <Destello at={116} fuerza={0.55} />
      <Fundido entrada={4} salida={10} />
    </AbsoluteFill>
  );
}

function Paso({ v, index }: { v: Variante; index: number }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const paso = v.pasos[index];
  const enter = spring({ frame, fps, config: { damping: 200, mass: 0.8 } });
  const out = interpolate(frame, [durationInFrames - 8, durationInFrames], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <Toma filter="saturate(0.8) brightness(0.55) blur(3px)" src={paso.fondo} zoom={[1.1, 1.18]} />
      <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(6,12,40,0.92) 0%, rgba(6,12,40,0.7) 45%, rgba(6,12,40,0.35) 100%)' }} />
      <AbsoluteFill style={{ opacity: 1 - out }}>
        <div style={{ position: 'absolute', left: 120, top: 330, width: 560 }}>
          <div style={{ fontFamily, fontWeight: 800, fontSize: 30, letterSpacing: '0.24em', color: C.azulElectrico, opacity: enter }}>0{index + 1} / 0{v.pasos.length}</div>
          <Reveal delay={3} style={{ ...titular, textTransform: 'none', letterSpacing: '-0.035em', fontSize: paso.palabra.length > 20 ? 66 : paso.palabra.length > 17 ? 74 : 96, lineHeight: 1.02, color: C.blanco, marginTop: 14 }}>{paso.palabra}</Reveal>
          <Reveal delay={12} style={{ fontFamily, fontWeight: 500, fontSize: 36, lineHeight: 1.3, color: 'rgba(255,255,255,0.85)', marginTop: 22 }}>{paso.detalle}</Reveal>
        </div>
        <div style={{ position: 'absolute', right: 110, top: 170, transform: `translateX(${(1 - enter) * 260}px) scale(${interpolate(frame, [0, durationInFrames], [0.98, 1.03])})`, opacity: enter, transformOrigin: '50% 50%' }}>
          <Navegador inicio={paso.inicio} src={paso.ui} />
        </div>
      </AbsoluteFill>
      <Destello fuerza={index === 0 ? 0 : 0.18} />
    </AbsoluteFill>
  );
}

function Solucion({ v }: { v: Variante }) {
  const { durationInFrames } = useVideoConfig();
  const each = Math.floor(durationInFrames / v.pasos.length);
  return (
    <AbsoluteFill style={{ background: C.azulOscuro }}>
      {v.pasos.map((p, i) => (
        <Sequence key={p.palabra} durationInFrames={each} from={i * each}>
          <Paso index={i} v={v} />
        </Sequence>
      ))}
      <Fundido entrada={10} salida={8} />
    </AbsoluteFill>
  );
}

function Cierre({ v }: { v: Variante }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const half = Math.floor(durationInFrames / 2);
  const pop = spring({ frame: frame - 20, fps, config: { damping: 200, mass: 0.9 } });
  const solid = interpolate(frame, [durationInFrames - 70, durationInFrames - 30], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Sequence durationInFrames={half}><Toma src={v.cierre.tomas[0]} /></Sequence>
      <Sequence from={half}><Toma src={v.cierre.tomas[1]} zoom={[1.0, 1.08]} /></Sequence>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 50%, rgba(6,12,40,0.55) 0%, rgba(6,12,40,0.88) 75%)' }} />
      <AbsoluteFill style={{ background: `linear-gradient(150deg, ${C.azul} 0%, ${C.azulOscuro} 100%)`, opacity: solid }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Img src={staticFile('img/logoatarblanco.png')} style={{ width: 200, height: 185, objectFit: 'contain', opacity: pop, transform: `scale(${0.75 + 0.25 * pop})` }} />
        <Reveal delay={30} style={{ ...titular, fontSize: 120, letterSpacing: '0.05em', color: C.blanco, marginTop: 20 }}>ATAR</Reveal>
        <Reveal delay={46} style={{ fontFamily, fontWeight: 600, fontSize: 44, color: 'rgba(255,255,255,0.92)', marginTop: 14 }}>{BAJADA}</Reveal>
        <Reveal delay={70} style={{ fontFamily, fontWeight: 700, fontSize: 34, letterSpacing: '0.12em', textTransform: 'uppercase', color: C.azulElectrico, marginTop: 30 }}>{v.cierre.lema}</Reveal>
      </AbsoluteFill>
      <Fundido entrada={6} salida={24} />
    </AbsoluteFill>
  );
}

const seq = (s: { from: number; dur: number }) => ({ from: s.from, durationInFrames: s.dur });

const MUSICA_SOLA = 0.3;
const MUSICA_BAJO_VOZ = 0.1;
const RAMPA = 0.4;

function volumenMusica(v: Variante, t: number) {
  if (!v.voz) return 1;
  // Cuánto "pesa" la voz en este instante (0 a 1), con rampas suaves en los bordes.
  const voz = Math.max(0, ...(v.vozTramos ?? []).map(([a, b]) => Math.min(1, (t - a + RAMPA) / RAMPA, (b + RAMPA - t) / RAMPA)));
  return MUSICA_SOLA - (MUSICA_SOLA - MUSICA_BAJO_VOZ) * voz;
}

export const Institucional = ({ v }: { v: Variante }) => (
  <AbsoluteFill style={{ background: '#000' }}>
    <Sequence {...seq(S.industria)} name="1 · Apertura"><Industria v={v} /></Sequence>
    <Sequence {...seq(S.problema)} name="2 · El problema"><Problema v={v} /></Sequence>
    <Sequence {...seq(S.giro)} name="3 · El giro"><Giro v={v} /></Sequence>
    <Sequence {...seq(S.solucion)} name="4 · La plataforma"><Solucion v={v} /></Sequence>
    <Sequence {...seq(S.cierre)} name="5 · Cierre"><Cierre v={v} /></Sequence>
    {/* Con voz, la música queda de fondo y se corre todavía más mientras se habla. */}
    <Audio src={staticFile(MUSICA)} volume={(f) => volumenMusica(v, f / FPS)} />
    {v.voz ? <Audio src={staticFile(v.voz)} /> : null}
  </AbsoluteFill>
);
