import type { ReactNode } from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, TEXTOS } from '../config';
import { Destello, clamp, fontFamily, titular } from '../ui';

/* Piezas del caos: genéricas a propósito, sin marcas de terceros. */

const base = { fontFamily, background: '#fff', borderRadius: 28, boxShadow: '0 30px 70px rgba(0,0,0,0.5)', color: '#0f172a' } as const;

function Badge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <div style={{ width: 92, height: 92, borderRadius: 20, background: color, color: '#fff', fontWeight: 900, fontSize: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {children}
    </div>
  );
}

function Mensaje({ nombre, texto, hora }: { nombre: string; texto: string; hora: string }) {
  return (
    <div style={{ ...base, width: 560, padding: '26px 30px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28, fontWeight: 700 }}>
        <span>{nombre}</span>
        <span style={{ color: '#94a3b8', fontWeight: 500 }}>{hora}</span>
      </div>
      <div style={{ marginTop: 10, fontSize: 32, lineHeight: 1.25, color: '#334155' }}>{texto}</div>
    </div>
  );
}

function Correo({ asunto, de }: { asunto: string; de: string }) {
  return (
    <div style={{ ...base, width: 640, padding: '24px 28px', display: 'flex', gap: 22, alignItems: 'center' }}>
      <div style={{ width: 20, height: 20, borderRadius: 10, background: '#2563eb', flexShrink: 0 }} />
      <div>
        <div style={{ fontSize: 26, color: '#64748b' }}>{de}</div>
        <div style={{ fontSize: 32, fontWeight: 800, marginTop: 4 }}>{asunto}</div>
      </div>
    </div>
  );
}

function Archivo({ tipo, color, nombre, peso }: { tipo: string; color: string; nombre: string; peso: string }) {
  return (
    <div style={{ ...base, width: 520, padding: 24, display: 'flex', gap: 22, alignItems: 'center' }}>
      <Badge color={color}>{tipo}</Badge>
      <div>
        <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.15 }}>{nombre}</div>
        <div style={{ fontSize: 24, color: '#64748b', marginTop: 6 }}>{peso}</div>
      </div>
    </div>
  );
}

function Planilla() {
  const filas = [['Proveedor', 'Precio', 'Plazo'], ['Proveedor A', '¿?', '15 d'], ['Proveedor B', '$ —', '¿?'], ['Proveedor C', 'llamar', '—'], ['Proveedor D', '¿?', '30 d']];
  return (
    <div style={{ ...base, width: 520, padding: 18, borderRadius: 20 }}>
      {filas.map((fila, r) => (
        <div key={r} style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr' }}>
          {fila.map((celda, c) => (
            <div key={c} style={{ border: '1px solid #cbd5e1', padding: '10px 12px', fontSize: 24, fontWeight: r === 0 ? 800 : 500, background: r === 0 ? '#e2e8f0' : '#fff', color: celda.includes('?') || celda === 'llamar' ? '#dc2626' : '#0f172a' }}>
              {celda}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Llamada({ texto }: { texto: string }) {
  return (
    <div style={{ ...base, background: '#111827', color: '#fff', width: 500, padding: '24px 28px', borderRadius: 999, display: 'flex', gap: 20, alignItems: 'center' }}>
      <div style={{ width: 60, height: 60, borderRadius: 30, background: '#ef4444', flexShrink: 0 }} />
      <div style={{ fontSize: 30, fontWeight: 700 }}>{texto}</div>
    </div>
  );
}

function Busqueda({ texto }: { texto: string }) {
  return (
    <div style={{ ...base, width: 640, padding: '24px 30px', borderRadius: 999, fontSize: 30, color: '#475569', display: 'flex', gap: 18, alignItems: 'center' }}>
      <div style={{ width: 30, height: 30, borderRadius: 15, border: '5px solid #94a3b8', flexShrink: 0 }} />
      {texto}
    </div>
  );
}

type Pieza = { at: number; x: number; y: number; rot: number; el: ReactNode };

const PIEZAS: Pieza[] = [
  { at: 2, x: 40, y: 250, rot: -5, el: <Mensaje hora="09:12" nombre="Proveedor A" texto="Hola, ¿me pasás medidas y cantidad?" /> },
  { at: 10, x: 470, y: 520, rot: 4, el: <Correo asunto="RE: RE: Precio rollos PP" de="ventas@proveedor…" /> },
  { at: 18, x: 60, y: 1320, rot: 3, el: <Archivo color="#dc2626" nombre="Catalogo_2023_FINAL.pdf" peso="18 MB" tipo="PDF" /> },
  { at: 26, x: 520, y: 1560, rot: -4, el: <Llamada texto="Llamada perdida (3)" /> },
  { at: 34, x: 420, y: 130, rot: 6, el: <Busqueda texto="proveedor big bags 1000 kg" /> },
  { at: 42, x: 30, y: 640, rot: -3, el: <Planilla /> },
  { at: 62, x: 500, y: 1240, rot: -6, el: <Mensaje hora="11:40" nombre="Comprador" texto="¿Tenés stock? Necesito precio hoy." /> },
  { at: 68, x: 20, y: 1600, rot: 5, el: <Correo asunto="Solicitud de cotización" de="compras@empresa…" /> },
  { at: 76, x: 520, y: 300, rot: -7, el: <Archivo color="#16a34a" nombre="Proveedores_v7.xlsx" peso="Modificado ayer" tipo="XLS" /> },
  { at: 84, x: 90, y: 60, rot: 3, el: <Llamada texto="Te llamo en 5 min" /> },
  { at: 92, x: 460, y: 760, rot: 5, el: <Mensaje hora="14:03" nombre="Proveedor C" texto="Te mando el PDF por mail." /> },
  { at: 122, x: 30, y: 420, rot: 6, el: <Archivo color="#f59e0b" nombre="Cotizacion_0231.pdf" peso="Vence hoy" tipo="COT" /> },
  { at: 126, x: 480, y: 1420, rot: -3, el: <Correo asunto="Cotización adjunta (v3)" de="proveedor B" /> },
  { at: 130, x: 110, y: 1140, rot: -6, el: <Archivo color="#dc2626" nombre="Presupuesto-final2.pdf" peso="¿Cuál era?" tipo="PDF" /> },
  { at: 134, x: 500, y: 60, rot: 4, el: <Mensaje hora="16:55" nombre="Proveedor D" texto="¿Te llegó la cotización?" /> },
  { at: 138, x: 10, y: 870, rot: 4, el: <Busqueda texto="cotización bolsas PP mail" /> },
  { at: 142, x: 540, y: 1000, rot: -5, el: <Archivo color="#f59e0b" nombre="Cotizacion_0198.pdf" peso="Sin respuesta" tipo="COT" /> },
  { at: 146, x: 260, y: 1700, rot: 2, el: <Llamada texto="Buzón de voz lleno" /> },
];

/** 4–10 s: demasiados canales, demasiada información. */
export function Problema() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const zoom = interpolate(frame, [0, durationInFrames], [1, 1.14]);
  // El temblor crece hacia el final.
  const shake = interpolate(frame, [100, durationInFrames], [0, 9], clamp);
  const sx = Math.sin(frame * 1.9) * shake;
  const sy = Math.cos(frame * 2.3) * shake;
  const out = interpolate(frame, [durationInFrames - 12, durationInFrames - 1], [0, 1], clamp);
  const index = Math.min(2, Math.floor(frame / 60));
  const local = frame - index * 60;
  const slam = spring({ frame: local, fps, config: { damping: 14, stiffness: 220, mass: 0.6 } });

  return (
    <AbsoluteFill style={{ background: '#0a0d14' }}>
      <AbsoluteFill style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.045) 2px, transparent 2px), linear-gradient(90deg, rgba(255,255,255,0.045) 2px, transparent 2px)', backgroundSize: '90px 90px' }} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px) scale(${zoom * (1 - out * 0.25)})`, filter: `blur(${out * 18}px)`, opacity: 1 - out }}>
        {PIEZAS.map((pieza, i) => {
          const s = spring({ frame: frame - pieza.at, fps, config: { damping: 13, stiffness: 180, mass: 0.7 } });
          const age = Math.max(0, frame - pieza.at);
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: pieza.x + Math.sin((frame + i * 40) / 19) * 12,
                top: pieza.y - age * 0.55,
                opacity: Math.min(1, s * 1.4),
                transform: `rotate(${pieza.rot + Math.sin((frame + i * 13) / 23) * 1.5}deg) scale(${0.55 + 0.45 * s})`,
              }}
            >
              {pieza.el}
            </div>
          );
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 50%, rgba(10,13,20,0) 0%, rgba(10,13,20,0.6) 90%)' }} />
      <Destello at={60} fuerza={0.22} />
      <Destello at={120} fuerza={0.22} />

      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: 1 - out }}>
        <div style={{ background: 'rgba(4,6,11,0.94)', padding: '44px 52px 40px', borderLeft: `12px solid ${index === 2 ? '#ff4d4f' : COLORS.azulElectrico}`, transform: `scale(${1.25 - 0.25 * slam}) rotate(${index === 1 ? 1.2 : index === 2 ? -1 : -1.2}deg)`, boxShadow: '0 40px 90px rgba(0,0,0,0.6)' }}>
          <div style={{ ...titular, fontSize: index === 2 ? 92 : 104, color: COLORS.blanco, whiteSpace: 'pre-line' }}>{TEXTOS.problema[index]}</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
