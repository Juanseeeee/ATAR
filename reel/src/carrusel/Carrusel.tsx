/**
 * Carrusel de Instagram (1080×1350, 4:5) que presenta la plataforma.
 * Cada cuadro de la composición es una placa: se exporta con
 *   npx remotion render src/index.ts AtarCarrusel ../videos/carrusel --sequence --image-format=png
 */
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { fontFamily } from '../ui';

export const CW = 1080;
export const CH = 1350;
const M = 88; // margen lateral

const C = {
  azul: '#1847ff',
  tinta: '#0b1533',
  gris: '#5b6478',
  linea: '#e4e7ef',
  fondo: '#f5f6f9',
  blanco: '#ffffff',
  noche: '#0b1533',
};

const h1: CSSProperties = { fontFamily, fontWeight: 700, letterSpacing: '-0.028em', lineHeight: 1.08, margin: 0 };
const texto: CSSProperties = { fontFamily, fontWeight: 400, fontSize: 30, lineHeight: 1.45, margin: 0 };
const etiqueta: CSSProperties = { fontFamily, fontWeight: 600, fontSize: 21, letterSpacing: '0.16em', textTransform: 'uppercase' };

/** Recorte de una captura de la plataforma (en píxeles de la captura, de 1600×1000). */
type Recorte = { src: string; x: number; y: number; w: number; h: number };
type Placa =
  | { tipo: 'portada' }
  | { tipo: 'problema' }
  | { tipo: 'solucion' }
  | { tipo: 'pantalla'; publico: 'Compradores' | 'Proveedores'; titulo: string; bajada: string; recorte: Recorte }
  | { tipo: 'cierre' };

const cap = (n: string) => `carrusel/${n}.png`;

export const PLACAS: Placa[] = [
  { tipo: 'portada' },
  { tipo: 'problema' },
  { tipo: 'solucion' },
  {
    tipo: 'pantalla', publico: 'Compradores',
    titulo: 'Encontrá productos y proveedores en un solo lugar.',
    bajada: 'Big Bags, bolsas, telas, cintas y maquinaria de toda la industria.',
    recorte: { src: cap('buscar-0.45'), x: 0, y: 100, w: 1200, h: 900 },
  },
  {
    tipo: 'pantalla', publico: 'Compradores',
    titulo: 'Una solicitud, varias cotizaciones.',
    bajada: 'Cargá el producto y sus especificaciones. La solicitud llega a los proveedores que lo fabrican.',
    recorte: { src: cap('solicitud-0.9'), x: 20, y: 100, w: 1180, h: 880 },
  },
  {
    tipo: 'pantalla', publico: 'Compradores',
    titulo: 'Compará las propuestas y elegí la mejor.',
    bajada: 'Precio, plazo y condiciones de cada proveedor, en una misma pantalla.',
    recorte: { src: cap('c-cotizaciones-0.45'), x: 16, y: 106, w: 1000, h: 500 },
  },
  {
    tipo: 'pantalla', publico: 'Compradores',
    titulo: 'Seguí cada pedido hasta la entrega.',
    bajada: 'El estado de tus compras siempre a la vista, sin llamar a nadie.',
    recorte: { src: cap('c-pedidos-0.45'), x: 16, y: 106, w: 990, h: 520 },
  },
  {
    tipo: 'pantalla', publico: 'Proveedores',
    titulo: 'Recibí solicitudes de toda la industria.',
    bajada: 'Compradores que buscan exactamente lo que fabricás. Vos elegís qué cotizar.',
    recorte: { src: cap('p-solicitudes-0.9'), x: 280, y: 120, w: 1300, h: 800 },
  },
  {
    tipo: 'pantalla', publico: 'Proveedores',
    titulo: 'Cotizá en minutos.',
    bajada: 'Precio por producto, plazo, condiciones de pago y validez, en un solo formulario.',
    recorte: { src: cap('cotizar-0.9'), x: 280, y: 80, w: 1300, h: 740 },
  },
  {
    tipo: 'pantalla', publico: 'Proveedores',
    titulo: 'Gestioná tus pedidos por etapa.',
    bajada: 'De producción a entrega. Cada cambio le llega al comprador al instante.',
    recorte: { src: cap('pedidos-0.9'), x: 280, y: 90, w: 1300, h: 760 },
  },
  {
    tipo: 'pantalla', publico: 'Proveedores',
    titulo: 'Medí tus resultados.',
    bajada: 'Ventas, cotizaciones enviadas, conversión y principales clientes.',
    recorte: { src: cap('p-reportes-0.45'), x: 280, y: 90, w: 1320, h: 760 },
  },
  { tipo: 'cierre' },
];

/* ---------------------------------------------------------------- piezas */

function Logo({ claro = false, size = 40 }: { claro?: boolean; size?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.3 }}>
      <Img src={staticFile(claro ? 'img/logoatarblanco.png' : 'img/logoatar.png')} style={{ height: size, width: size * 1.08, objectFit: 'contain' }} />
      <span style={{ fontFamily, fontWeight: 800, fontSize: size * 0.6, letterSpacing: '0.08em', color: claro ? C.blanco : C.tinta }}>ATAR</span>
    </div>
  );
}

/** Logo arriba y barra de avance abajo: lo que se repite en todas. */
function Marco({ index, total, oscuro }: { index: number; total: number; oscuro: boolean }) {
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', top: 72, left: M, right: M, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Logo claro={oscuro} />
      </div>
      <div style={{ position: 'absolute', left: M, right: M, bottom: 64, display: 'flex', alignItems: 'center', gap: 28 }}>
        <div style={{ flex: 1, display: 'flex', gap: 6 }}>
          {Array.from({ length: total }, (_, i) => (
            <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= index ? (oscuro ? C.blanco : C.azul) : oscuro ? 'rgba(255,255,255,0.18)' : C.linea }} />
          ))}
        </div>
        {index < total - 1 ? <span style={{ fontFamily, fontSize: 32, color: oscuro ? C.blanco : C.azul, lineHeight: 1 }}>→</span> : null}
      </div>
    </AbsoluteFill>
  );
}

function Etiqueta({ children, claro = false }: { children: ReactNode; claro?: boolean }) {
  return <div style={{ ...etiqueta, color: claro ? '#9db4ff' : C.azul }}>{children}</div>;
}

/* ---------------------------------------------------------------- placas */

function Portada() {
  return (
    <AbsoluteFill style={{ background: C.blanco }}>
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${C.blanco} 0%, ${C.fondo} 100%)` }} />
      <div style={{ position: 'absolute', left: M, right: M, top: 230 }}>
        <Etiqueta>Plataforma B2B · Industria de la rafia</Etiqueta>
        <h1 style={{ ...h1, fontSize: 92, color: C.tinta, marginTop: 34 }}>
          Comprar y vender en la industria, <span style={{ color: C.azul }}>ahora es simple.</span>
        </h1>
      </div>
      <Img src={staticFile('carrusel/prod/rollo.png')} style={{ position: 'absolute', width: 900, left: 330, top: 700, objectFit: 'contain' }} />
      <Img src={staticFile('carrusel/prod/bigbag.png')} style={{ position: 'absolute', width: 820, left: -40, top: 640, objectFit: 'contain' }} />
    </AbsoluteFill>
  );
}

function Problema() {
  const items = [
    'Encontrar proveedores lleva días.',
    'Cada cotización llega por un canal distinto: mail, teléfono o WhatsApp.',
    'Comparar propuestas termina en una planilla.',
  ];
  return (
    <AbsoluteFill style={{ background: C.blanco, padding: `230px ${M}px 0` }}>
      <Etiqueta>El problema</Etiqueta>
      <h1 style={{ ...h1, fontSize: 74, color: C.tinta, marginTop: 34 }}>Comprar y vender en la industria todavía es lento.</h1>
      <div style={{ marginTop: 80, borderTop: `1px solid ${C.linea}` }}>
        {items.map((t) => (
          <div key={t} style={{ display: 'flex', gap: 40, padding: '40px 0', borderBottom: `1px solid ${C.linea}` }}>
            <p style={{ ...texto, fontSize: 36, color: C.tinta, flex: 1 }}>{t}</p>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
}

function Solucion() {
  const pasos = [
    ['Solicitar', 'El comprador publica lo que necesita.'],
    ['Cotizar', 'Los proveedores responden con su propuesta.'],
    ['Concretar', 'Se elige la mejor y se sigue el pedido.'],
  ];
  return (
    <AbsoluteFill style={{ background: C.noche, padding: `230px ${M}px 0` }}>
      <Etiqueta claro>La solución</Etiqueta>
      <h1 style={{ ...h1, fontSize: 80, color: C.blanco, marginTop: 34 }}>ATAR, el punto de encuentro de la industria de la rafia.</h1>
      <p style={{ ...texto, color: 'rgba(255,255,255,0.7)', marginTop: 34, maxWidth: 820 }}>Compradores y proveedores, conectados en una sola plataforma.</p>
      <div style={{ marginTop: 84, display: 'flex', flexDirection: 'column', gap: 0, borderTop: '1px solid rgba(255,255,255,0.14)' }}>
        {pasos.map(([t, d]) => (
          <div key={t} style={{ display: 'flex', alignItems: 'baseline', gap: 40, padding: '34px 0', borderBottom: '1px solid rgba(255,255,255,0.14)' }}>
            <span style={{ fontFamily, fontWeight: 700, fontSize: 40, color: C.blanco, width: 250, letterSpacing: '-0.02em' }}>{t}</span>
            <span style={{ ...texto, fontSize: 28, color: 'rgba(255,255,255,0.7)', flex: 1 }}>{d}</span>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
}

function Captura({ r, width }: { r: Recorte; width: number }) {
  const k = width / r.w;
  return (
    <div style={{ width, height: r.h * k, overflow: 'hidden', position: 'relative', background: C.blanco, border: `1px solid ${C.linea}`, boxShadow: '0 30px 70px rgba(15,23,42,0.12), 0 4px 14px rgba(15,23,42,0.06)' }}>
      <Img src={staticFile(r.src)} style={{ position: 'absolute', width: 1600 * k, height: 1000 * k, left: -r.x * k, top: -r.y * k, maxWidth: 'none' }} />
    </div>
  );
}

function PlacaPantalla({ p }: { p: Extract<Placa, { tipo: 'pantalla' }> }) {
  return (
    <AbsoluteFill style={{ background: C.fondo }}>
      <div style={{ position: 'absolute', left: M, right: M, top: 200 }}>
        <Etiqueta>{p.publico}</Etiqueta>
        <h1 style={{ ...h1, fontSize: 62, color: C.tinta, marginTop: 26 }}>{p.titulo}</h1>
        <p style={{ ...texto, color: C.gris, marginTop: 24 }}>{p.bajada}</p>
      </div>
      <div style={{ position: 'absolute', left: M, right: M, top: 560, bottom: 150, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Captura r={p.recorte} width={CW - 2 * M} />
      </div>
    </AbsoluteFill>
  );
}

function Cierre() {
  return (
    <AbsoluteFill style={{ background: C.noche, alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: `0 ${M}px` }}>
      <Img src={staticFile('img/logoatarblanco.png')} style={{ width: 150, height: 138, objectFit: 'contain' }} />
      <h1 style={{ ...h1, fontSize: 88, color: C.blanco, marginTop: 52 }}>Sumate a ATAR.</h1>
      <p style={{ ...texto, fontSize: 32, color: 'rgba(255,255,255,0.72)', marginTop: 26 }}>El punto de encuentro de la industria de la rafia.</p>
      <div style={{ display: 'flex', gap: 20, marginTop: 70 }}>
        <span style={{ fontFamily, fontWeight: 600, fontSize: 30, color: C.blanco, background: C.azul, padding: '24px 44px', borderRadius: 14 }}>Soy comprador</span>
        <span style={{ fontFamily, fontWeight: 600, fontSize: 30, color: C.blanco, border: '1.5px solid rgba(255,255,255,0.45)', padding: '24px 44px', borderRadius: 14 }}>Soy proveedor</span>
      </div>
      <div style={{ ...etiqueta, color: 'rgba(255,255,255,0.55)', marginTop: 90 }}>Solicitar · Cotizar · Concretar</div>
    </AbsoluteFill>
  );
}

export const Carrusel = () => {
  const index = useCurrentFrame();
  const p = PLACAS[index];
  const oscuro = p.tipo === 'solucion' || p.tipo === 'cierre';
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      {p.tipo === 'portada' ? <Portada /> : null}
      {p.tipo === 'problema' ? <Problema /> : null}
      {p.tipo === 'solucion' ? <Solucion /> : null}
      {p.tipo === 'pantalla' ? <PlacaPantalla p={p} /> : null}
      {p.tipo === 'cierre' ? <Cierre /> : null}
      <Marco index={index} oscuro={oscuro} total={PLACAS.length} />
    </AbsoluteFill>
  );
};
