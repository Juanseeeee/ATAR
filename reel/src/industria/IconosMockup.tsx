import type { ReactNode } from 'react';
import { AbsoluteFill } from 'remotion';
import { fontFamily } from '../ui';
import { P, type Pt, circle, hull, onLeft, pts, shade } from './iso';
import { AZUL, BigBag, Bobbin, Box, Cylinder, FabricRoll, Machine, NAVY, PelletBag, Poly, SackStack, Shadow, WHITE, tone } from './objetos';

/**
 * Mockup: íconos de productos y categorías en el estilo isométrico del reel.
 * Muestra cómo se verían en las tarjetas del inicio y en la fila de rubros del
 * panel del comprador.
 */

export const MW = 1920;
export const MH = 1290;

/* ------------------------------------------------------- objetos nuevos */

/** Balde de tinta con tapa de color y manija. */
function InkBucket({ x, y, color }: { x: number; y: number; color: string }) {
  const r = 0.42;
  const h = 0.62;
  const top = P(x, y, h + 0.05);
  return (
    <g>
      <Shadow d={r * 2} w={r * 2} x={x - r} y={y - r} k={0.12} o={0.12} />
      <Cylinder axis="z" body="#eef3fc" c={[x, y, 0]} cap="#ffffff" len={h} r={r} />
      <Poly fill={color} opacity={0.95} p={[P(x - r * 0.72, y + r * 0.72, h * 0.3), P(x + r * 0.72, y + r * 0.72, h * 0.3), P(x + r * 0.72, y + r * 0.72, h * 0.62), P(x - r * 0.72, y + r * 0.72, h * 0.62)]} />
      <polygon fill={color} points={pts(circle([x, y, h + 0.02], 'z', r * 1.02))} stroke="rgba(11,23,56,0.2)" strokeWidth={0.8} />
      <polygon fill={shade(color, 0.25)} points={pts(circle([x, y, h + 0.03], 'z', r * 0.7))} />
      <path d={`M${P(x - r, y, h)[0]} ${P(x - r, y, h)[1]} Q${top[0]} ${top[1] - 34} ${P(x + r, y, h)[0]} ${P(x + r, y, h)[1]}`} fill="none" stroke="#6b7a96" strokeWidth={2.5} />
    </g>
  );
}

/** Rollo de cuerda: espiras apiladas con la punta suelta. */
function RopeCoil({ x, y }: { x: number; y: number }) {
  const rings: ReactNode[] = [];
  for (let i = 0; i < 6; i += 1) {
    const ring = circle([x, y, 0.08 + i * 0.13], 'z', 0.78 - (i % 2) * 0.03, 40);
    rings.push(<polygon key={`o${i}`} fill="none" points={pts(ring)} stroke={NAVY} strokeOpacity={0.25} strokeWidth={11} />);
    rings.push(<polygon key={i} fill="none" points={pts(ring)} stroke={i % 2 ? '#3a74ff' : AZUL} strokeWidth={8} />);
    rings.push(<polygon key={`h${i}`} fill="none" points={pts(ring)} stroke="#ffffff" strokeDasharray="3 7" strokeOpacity={0.55} strokeWidth={2} />);
  }
  const a = P(x + 0.78, y, 0.73);
  const b = P(x + 1.3, y + 0.5, 0.05);
  const c = P(x + 1.6, y + 1.0, 0.05);
  return (
    <g>
      <Shadow d={1.6} w={1.6} x={x - 0.8} y={y - 0.8} k={0.12} o={0.1} />
      <polygon fill="#e9effa" points={pts(circle([x, y, 0.06], 'z', 0.5, 32))} />
      {rings}
      <path d={`M${a[0]} ${a[1]} Q${b[0]} ${b[1] - 40} ${c[0]} ${c[1]}`} fill="none" stroke={AZUL} strokeLinecap="round" strokeWidth={8} />
    </g>
  );
}

/** Rollo de cinta (cintilla): cilindro bajo con núcleo grande. */
function TapeRoll({ x, y, z = 0, color = AZUL }: { x: number; y: number; z?: number; color?: string }) {
  const r = 0.62;
  return (
    <g>
      <Cylinder axis="z" body={color} c={[x, y, z]} cap={shade(color, 0.3)} len={0.32} r={r} />
      <polygon fill="#ffffff" points={pts(circle([x, y, z + 0.33], 'z', r * 0.42, 28))} />
      <polygon fill="#cfdcf3" points={pts(circle([x, y, z + 0.33], 'z', r * 0.3, 28))} />
      {[0.55, 0.7, 0.85].map((k) => (
        <polygon key={k} fill="none" opacity={0.35} points={pts(circle([x, y, z + 0.33], 'z', r * k, 28))} stroke="#ffffff" strokeWidth={1} />
      ))}
    </g>
  );
}

/** Bolsa de polipropileno parada, con impresión. */
function StandingBag({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const b = { x, y, w: 0.95 * s, d: 0.36 * s, h: 1.35 * s };
  return (
    <g>
      <Shadow d={b.d} w={b.w} x={x} y={y} k={0.12} o={0.12} />
      <Box b={b} t={{ top: '#f7f9fe', left: '#eef3fc', right: '#cfdbef' }} />
      <Poly fill={AZUL} p={onLeft(b, b.w * 0.18, b.h * 0.35, b.w * 0.64, b.h * 0.34)} />
      <Poly fill="#ffffff" opacity={0.85} p={onLeft(b, b.w * 0.3, b.h * 0.47, b.w * 0.4, b.h * 0.1)} />
      <Poly fill="#dfe7f5" p={onLeft(b, 0, b.h - 0.12 * s, b.w, 0.06 * s)} />
    </g>
  );
}

/** Montoncito de pellets de polímero. */
function Pellets({ x, y }: { x: number; y: number }) {
  const dots: ReactNode[] = [];
  let seed = 3;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 120; i += 1) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 0.8;
    const z = Math.max(0, (0.8 - r) * 0.75 - rnd() * 0.08);
    const [px, py] = P(x + Math.cos(a) * r, y + Math.sin(a) * r, z);
    dots.push(<ellipse key={i} cx={px} cy={py} fill={i % 5 === 0 ? '#c9d7f0' : '#ffffff'} rx={6} ry={4.6} stroke="#9fb3d9" strokeWidth={0.8} />);
  }
  return (
    <g>
      <Shadow d={1.5} w={1.5} x={x - 0.75} y={y - 0.75} k={0.1} o={0.1} />
      {dots}
    </g>
  );
}

/** Cota de medida (para "A medida"). */
function Measure({ a, b, label }: { a: [number, number, number]; b: [number, number, number]; label: string }) {
  const p = P(...a);
  const q = P(...b);
  const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  return (
    <g>
      <line stroke={AZUL} strokeDasharray="5 4" strokeWidth={2.5} x1={p[0]} x2={q[0]} y1={p[1]} y2={q[1]} />
      <circle cx={p[0]} cy={p[1]} fill={AZUL} r={4.5} />
      <circle cx={q[0]} cy={q[1]} fill={AZUL} r={4.5} />
      <rect fill="#ffffff" height={26} rx={13} stroke={AZUL} strokeWidth={2} width={label.length * 11 + 22} x={m[0] - (label.length * 11 + 22) / 2} y={m[1] - 13} />
      <text fill={AZUL} fontFamily={fontFamily} fontSize={16} fontWeight={800} textAnchor="middle" x={m[0]} y={m[1] + 6}>{label}</text>
    </g>
  );
}

/* ------------------------------------------------------------ íconos */

type Kind =
  | 'telas' | 'sacos' | 'maquinaria' | 'bigbags' | 'insumos'
  | 'bolsas' | 'rollos' | 'tintas' | 'cuerdas' | 'hilos' | 'polimeros' | 'cintas' | 'amedida';

/** Cada ícono: dibujo + caja 3D que ocupa (para encuadrarlo solo). */
const ICONS: Record<Kind, { node: ReactNode; box: [number, number, number, number, number, number] }> = {
  telas: {
    node: (
      <g>
        <Poly fill="#f4f7fd" p={[P(0.1, 1.15, 0.01), P(2.0, 1.15, 0.01), P(2.0, 2.9, 0.01), P(0.1, 2.9, 0.01)]} stroke="#cdd9ef" sw={1} />
        {[1.5, 1.9, 2.3, 2.7].map((v) => <Poly key={v} fill={AZUL} opacity={0.25} p={[P(0.1, v, 0.02), P(2.0, v, 0.02), P(2.0, v + 0.06, 0.02), P(0.1, v + 0.06, 0.02)]} />)}
        <FabricRoll s={0.85} x={0.15} y={-0.45} />
        <FabricRoll x={0.05} y={0.6} />
      </g>
    ),
    box: [0, -1.1, 0, 2.1, 2.9, 1.2],
  },
  sacos: {
    node: (
      <g>
        <SackStack rows={5} x={0} y={0} />
        <StandingBag x={1.75} y={0.55} />
      </g>
    ),
    box: [0, 0, 0, 2.7, 1.1, 1.45],
  },
  maquinaria: { node: <Machine f={20} x={0} y={0} />, box: [0, 0, 0, 3.75, 1.6, 2.0] },
  bigbags: {
    node: (
      <g>
        <BigBag x={0} y={0} />
        <BigBag s={0.82} x={1.5} y={0.4} />
      </g>
    ),
    box: [0, 0, 0, 2.5, 1.4, 1.75],
  },
  insumos: {
    node: (
      <g>
        <g>
          <Box b={{ x: 0, y: 0, w: 1.2, d: 0.8, h: 0.14 }} t={tone('#c79a62', 0.15, -0.2)} />
          <PelletBag x={0.12} y={0.08} z={0.14} />
          <PelletBag x={0.18} y={0.1} z={0.46} />
        </g>
        <InkBucket color={AZUL} x={1.9} y={0.45} />
        <Bobbin x={0.95} y={1.35} />
        <Bobbin x={1.65} y={1.55} />
      </g>
    ),
    box: [0, 0, 0, 2.35, 1.95, 1.0],
  },
  bolsas: {
    node: (
      <g>
        {[0, 1, 2, 3].map((i) => (
          <Box key={i} b={{ x: 0.05 * i, y: 0.1, z: i * 0.07, w: 1.3, d: 0.95, h: 0.06 }} t={{ top: i === 3 ? '#ffffff' : '#f2f6fd', left: '#dfe7f5', right: '#c6d3ea' }} />
        ))}
        <Poly fill={AZUL} p={[P(0.45, 0.35, 0.29), P(1.0, 0.35, 0.29), P(1.0, 0.8, 0.29), P(0.45, 0.8, 0.29)]} />
        <StandingBag x={1.55} y={0.25} />
      </g>
    ),
    box: [0, 0, 0, 2.5, 1.1, 1.4],
  },
  rollos: {
    node: (
      <g>
        <FabricRoll x={0} y={0.2} />
        <FabricRoll x={0} y={1.35} />
        <FabricRoll s={0.9} x={0.1} y={0.75} z={0.95} />
      </g>
    ),
    box: [0, -0.4, 0, 1.95, 1.95, 1.95],
  },
  tintas: {
    node: (
      <g>
        <InkBucket color={NAVY} x={0.4} y={0.4} />
        <InkBucket color={AZUL} x={1.4} y={0.5} />
        <InkBucket color="#5f93ff" x={0.75} y={1.4} />
      </g>
    ),
    box: [0, 0, 0, 1.85, 1.85, 0.9],
  },
  cuerdas: { node: <RopeCoil x={0.8} y={0.8} />, box: [0, 0, 0, 1.9, 1.9, 0.9] },
  hilos: {
    node: (
      <g>
        <Box b={{ x: 0, y: 0, w: 1.9, d: 1.3, h: 0.14 }} t={tone('#c79a62', 0.15, -0.2)} />
        {[0, 1].map((j) => [0, 1, 2].map((i) => <Bobbin key={`${i}${j}`} x={0.38 + i * 0.58} y={0.36 + j * 0.6} z={0.14} />))}
      </g>
    ),
    box: [0, 0, 0, 1.9, 1.3, 0.9],
  },
  polimeros: {
    node: (
      <g>
        <Pellets x={1.55} y={1.2} />
        <PelletBag s={1.25} x={0} y={0} />
        <PelletBag s={1.25} x={0.05} y={0.02} z={0.4} />
      </g>
    ),
    box: [0, 0, 0, 2.3, 1.95, 0.85],
  },
  cintas: {
    node: (
      <g>
        <TapeRoll x={0.7} y={0.7} />
        <TapeRoll x={0.7} y={0.7} z={0.34} color="#3a74ff" />
        <TapeRoll x={1.75} y={1.15} color={NAVY} />
      </g>
    ),
    box: [0, 0, 0, 2.4, 1.8, 0.75],
  },
  amedida: {
    node: (
      <g>
        <BigBag x={0.3} y={0.3} />
        <Measure a={[0.3, 1.8, 0]} b={[1.45, 1.8, 0]} label="90 cm" />
        <Measure a={[1.95, 0.3, 0.16]} b={[1.95, 0.3, 1.41]} label="120" />
      </g>
    ),
    box: [0.2, 0.2, 0, 2.0, 1.9, 1.75],
  },
};

/** Encaja el ícono en un cuadro de `size` px, apoyado abajo y centrado. */
function IsoIcon({ kind, size }: { kind: Kind; size: number }) {
  const { node, box } = ICONS[kind];
  const [x0, y0, z0, x1, y1, z1] = box;
  const corners: Pt[] = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) corners.push(P(x, y, z));
  const minX = Math.min(...corners.map((c) => c[0]));
  const maxX = Math.max(...corners.map((c) => c[0]));
  const minY = Math.min(...corners.map((c) => c[1]));
  const maxY = Math.max(...corners.map((c) => c[1]));
  const k = Math.min(size / (maxX - minX), size / (maxY - minY)) * 0.92;
  const tx = size / 2 - ((minX + maxX) / 2) * k;
  const ty = size - 4 - maxY * k;
  return (
    <svg height={size} style={{ overflow: 'visible' }} viewBox={`0 0 ${size} ${size}`} width={size}>
      <g transform={`translate(${tx} ${ty}) scale(${k})`}>{node}</g>
    </svg>
  );
}

/* ------------------------------------------------------------- mockup */

const HOME: { kind: Kind; title: string; text: string }[] = [
  { kind: 'telas', title: 'Telas', text: 'Rafia y tejidos industriales' },
  { kind: 'sacos', title: 'Sacos / Bolsas PP', text: 'Sacos, bolsas y envases de polipropileno' },
  { kind: 'maquinaria', title: 'Maquinaria', text: 'Equipos y soluciones para tu planta' },
  { kind: 'bigbags', title: 'BigBags', text: 'Bolsones, jumbo y supersacos' },
  { kind: 'insumos', title: 'Insumos', text: 'Polímeros, tintas, hilos, cintas y aditivos' },
];

const BUYER: { kind: Kind; label: string }[] = [
  { kind: 'bigbags', label: 'Big Bags' },
  { kind: 'bolsas', label: 'Bolsas PP' },
  { kind: 'rollos', label: 'Rollos y telas' },
  { kind: 'maquinaria', label: 'Maquinarias' },
  { kind: 'sacos', label: 'Sacos' },
  { kind: 'tintas', label: 'Tintas' },
  { kind: 'cuerdas', label: 'Cuerdas/Cordones' },
];

const REST: { kind: Kind; label: string }[] = [
  { kind: 'hilos', label: 'Hilos' },
  { kind: 'polimeros', label: 'Polímeros' },
  { kind: 'cintas', label: 'Cintas/Cintillas' },
  { kind: 'amedida', label: 'A medida' },
];

const label = (size: number, weight = 700, color = NAVY) => ({ fontFamily, fontSize: size, fontWeight: weight, color, letterSpacing: '-0.02em' });

function Section({ n, title, note, children }: { n: string; title: string; note: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: 56 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
        <span style={{ ...label(18, 800, AZUL), background: '#e3ecff', borderRadius: 999, padding: '6px 14px' }}>{n}</span>
        <span style={label(30, 800)}>{title}</span>
        <span style={label(19, 500, '#64748b')}>{note}</span>
      </div>
      <div style={{ marginTop: 24 }}>{children}</div>
    </div>
  );
}

export function IconosMockup() {
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg,#f5f8ff 0%,#eaf1fe 100%)', padding: '70px 90px', fontFamily }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={label(52, 800)}>Íconos isométricos de productos y categorías</div>
          <div style={{ ...label(24, 500, '#475569'), marginTop: 10 }}>
            Mismo estilo que el reel: volumen, luz desde arriba a la izquierda y la paleta azul de ATAR.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {[AZUL, '#0B1738', '#E8EDF5', '#FFFFFF'].map((c) => (
            <span key={c} style={{ width: 44, height: 44, borderRadius: 12, background: c, border: '2px solid #d4dff3' }} />
          ))}
        </div>
      </div>

      <Section n="1" note="5 tarjetas de categorías" title="Inicio de la web">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 22 }}>
          {HOME.map((c) => (
            <div key={c.kind} style={{ background: '#fff', borderRadius: 26, border: '1px solid #dfe7f5', boxShadow: '0 14px 34px rgba(15,23,42,0.07)', overflow: 'hidden' }}>
              <div style={{ height: 230, background: 'radial-gradient(70% 70% at 50% 60%, #e4edff 0%, #f4f7fe 70%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <IsoIcon kind={c.kind} size={196} />
              </div>
              <div style={{ padding: '20px 24px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
                <div>
                  <div style={label(26, 800)}>{c.title}</div>
                  <div style={{ ...label(17, 500, '#64748b'), marginTop: 6, lineHeight: 1.35 }}>{c.text}</div>
                </div>
                <span style={{ flexShrink: 0, width: 40, height: 40, borderRadius: 12, background: AZUL, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700 }}>→</span>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section n="2" note="fila de rubros del inicio" title="Panel del comprador">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', background: '#fff', borderRadius: 20, border: '1px solid #c9d6ee', overflow: 'hidden' }}>
          {BUYER.map((c, i) => (
            <div key={c.label} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '18px 16px', borderLeft: i ? '1px solid #dfe7f5' : 'none' }}>
              <div style={{ width: 84, height: 84, borderRadius: 18, background: '#f1f5fe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <IsoIcon kind={c.kind} size={72} />
              </div>
              <span style={{ ...label(18, 700), lineHeight: 1.2 }}>{c.label.replace('/', '/​')}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section n="3" note="hilos, polímeros, cintas y pedidos a medida" title="Resto del catálogo">
        <div style={{ display: 'flex', gap: 22 }}>
          {REST.map((c) => (
            <div key={c.label} style={{ width: 200, background: '#fff', borderRadius: 22, border: '1px solid #dfe7f5', padding: '18px 0 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <IsoIcon kind={c.kind} size={130} />
              <span style={label(19, 700)}>{c.label}</span>
            </div>
          ))}
          <div style={{ flex: 1, borderRadius: 22, border: '2px dashed #c4d4f2', padding: '22px 28px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10 }}>
            <span style={label(21, 800)}>Cómo se usarían</span>
            <span style={{ ...label(17, 500, '#475569'), lineHeight: 1.45 }}>
              Se exportan como PNG transparentes (o SVG) y reemplazan los íconos actuales de <b>public/categorias</b>. Al estar dibujados en código, cualquier rubro nuevo se agrega con el mismo estilo y la misma luz.
            </span>
          </div>
        </div>
      </Section>
    </AbsoluteFill>
  );
}

export { WHITE, hull };
