import type { ReactNode } from 'react';
import { type BoxSpec, P, type Pt, boxFaces, circle, hull, onLeft, onRight, onTop, pts, shade } from './iso';

/** Identidad ATAR. */
export const AZUL = '#1557F5';
export const NAVY = '#0B1738';
export const GRIS = '#E8EDF5';
export const BLANCO = '#FFFFFF';

/* -------------------------------------------------------------- básicos */

type Tone = { top: string; left: string; right: string; stroke?: string };

/** Tono de una caja a partir de un color base: techo claro, frente izq. medio, frente der. oscuro. */
export const tone = (base: string, light = 0.18, dark = -0.18): Tone => ({ top: shade(base, light), left: base, right: shade(base, dark) });
export const WHITE: Tone = { top: '#ffffff', left: '#e6edf9', right: '#c7d4ec' };
export const BLUE: Tone = { top: '#4f86ff', left: '#2263ff', right: '#123fc0' };
export const DARKBLUE: Tone = { top: '#2c4f9e', left: '#1a3373', right: '#10224f' };
export const STEEL: Tone = { top: '#dfe7f5', left: '#b8c7e2', right: '#93a6ca' };

export function Box({ b, t, opacity = 1, edge = true }: { b: BoxSpec; t: Tone; opacity?: number; edge?: boolean }) {
  const f = boxFaces(b);
  const s = edge ? { stroke: 'rgba(11,23,56,0.18)', strokeWidth: 0.8, strokeLinejoin: 'round' as const } : {};
  return (
    <g opacity={opacity}>
      <polygon fill={t.left} points={pts(f.left)} {...s} />
      <polygon fill={t.right} points={pts(f.right)} {...s} />
      <polygon fill={t.top} points={pts(f.top)} {...s} />
    </g>
  );
}

export const Poly = ({ p, fill, opacity, stroke, sw }: { p: Pt[]; fill: string; opacity?: number; stroke?: string; sw?: number }) => (
  <polygon fill={fill} opacity={opacity} points={pts(p)} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
);

/** Sombra suave en el piso bajo un objeto. */
export function Shadow({ x, y, w, d, k = 0.35, o = 0.14 }: { x: number; y: number; w: number; d: number; k?: number; o?: number }) {
  return <Poly fill={NAVY} opacity={o} p={[P(x + k, y + k), P(x + w + k * 2.2, y + k), P(x + w + k * 2.2, y + d + k * 2.2), P(x + k, y + d + k * 2.2)]} />;
}

/** Cilindro: eje x, y o z. `stripes` dibuja vueltas de tela/hilo que giran con `spin`. */
export function Cylinder({
  c,
  axis,
  r,
  len,
  body,
  cap,
  core,
  stripes = 0,
  spin = 0,
  stripeColor,
}: {
  c: [number, number, number];
  axis: 'x' | 'y' | 'z';
  r: number;
  len: number;
  body: string;
  cap: string;
  core?: string;
  stripes?: number;
  spin?: number;
  stripeColor?: string;
}) {
  const end: [number, number, number] = axis === 'x' ? [c[0] + len, c[1], c[2]] : axis === 'y' ? [c[0], c[1] + len, c[2]] : [c[0], c[1], c[2] + len];
  const a = circle(c, axis, r);
  const b = circle(end, axis, r);
  const lines: ReactNode[] = [];
  for (let i = 0; i < stripes; i += 1) {
    const k = ((i / stripes + spin) % 1 + 1) % 1;
    const t = 0.08 + k * 0.84;
    const m: [number, number, number] = [c[0] + (end[0] - c[0]) * t, c[1] + (end[1] - c[1]) * t, c[2] + (end[2] - c[2]) * t];
    // Solo el arco que mira al observador (cara +x +y +z).
    const half: Pt[] = [];
    for (let j = 0; j <= 24; j += 1) {
      const ang = -0.96 + (j / 24) * 3.49;
      const a = Math.cos(ang) * r * 1.002;
      const bb = Math.sin(ang) * r * 1.002;
      half.push(axis === 'z' ? P(m[0] + a, m[1] + bb, m[2]) : axis === 'x' ? P(m[0], m[1] + a, m[2] + bb) : P(m[0] + a, m[1], m[2] + bb));
    }
    lines.push(<polyline key={i} fill="none" opacity={0.55} points={pts(half)} stroke={stripeColor ?? shade('#1557F5', 0.25)} strokeWidth={1.4} />);
  }
  return (
    <g>
      <polygon fill={body} points={pts(hull([...a, ...b]))} stroke="rgba(11,23,56,0.18)" strokeWidth={0.8} />
      {lines}
      <polygon fill={cap} points={pts(b)} stroke="rgba(11,23,56,0.2)" strokeWidth={0.8} />
      {core ? <polygon fill={core} points={pts(circle(end, axis, r * 0.32))} /> : null}
    </g>
  );
}

/* ------------------------------------------------------------- edificios */

type BuildingProps = BoxSpec & {
  t?: Tone;
  doors?: number;
  windows?: boolean;
  roof?: 'flat' | 'saw';
  fans?: boolean;
  sign?: boolean;
};

/** Nave industrial: frente con portones, ventanas en banda, techo plano con extractores o diente de sierra. */
export function Building({ x, y, z = 0, w, d, h, t = BLUE, doors = 2, windows = true, roof = 'flat', fans = true, sign = false }: BuildingProps) {
  const b = { x, y, z, w, d, h };
  const parts: ReactNode[] = [];
  parts.push(<Shadow key="sh" d={d} w={w} x={x} y={y} k={0.5} />);
  parts.push(<Box key="b" b={b} t={t} />);
  // Zócalo claro.
  parts.push(<Poly key="zl" fill="rgba(255,255,255,0.18)" p={onLeft(b, 0, 0, w, 0.25)} />);
  parts.push(<Poly key="zr" fill="rgba(0,0,0,0.08)" p={onRight(b, 0, 0, d, 0.25)} />);
  // Paneles verticales del revestimiento.
  for (let u = 0.8; u < w; u += 0.8) parts.push(<Poly key={`pl${u}`} fill="rgba(11,23,56,0.07)" p={onLeft(b, u, 0.25, 0.05, h - 0.4)} />);
  for (let u = 0.8; u < d; u += 0.8) parts.push(<Poly key={`pr${u}`} fill="rgba(11,23,56,0.08)" p={onRight(b, u, 0.25, 0.05, h - 0.4)} />);
  if (windows) {
    parts.push(<Poly key="wl" fill="#bcd3ff" opacity={0.85} p={onLeft(b, 0.4, h - 0.85, w - 0.8, 0.42)} />);
    parts.push(<Poly key="wr" fill="#9db9f5" opacity={0.85} p={onRight(b, 0.4, h - 0.85, d - 0.8, 0.42)} />);
  }
  const gap = w / (doors + 1);
  for (let i = 0; i < doors; i += 1) {
    const u = gap * (i + 1) - 0.65;
    parts.push(<Poly key={`df${i}`} fill="#eaf1ff" p={onLeft(b, u - 0.14, 0, 1.58, 1.95)} />);
    parts.push(<Poly key={`d${i}`} fill={NAVY} p={onLeft(b, u, 0, 1.3, 1.8)} />);
    parts.push(<Poly key={`dl${i}`} fill="#ff4d6d" p={onLeft(b, u + 0.5, 1.88, 0.3, 0.1)} />);
  }
  if (roof === 'flat') {
    parts.push(<Poly key="rim" fill="rgba(255,255,255,0.35)" p={onTop(b, 0, 0, w, d)} />);
    parts.push(<Poly key="rin" fill={t.top} p={onTop(b, 0.2, 0.2, w - 0.4, d - 0.4)} />);
    if (fans) {
      const fb = { x: x + w * 0.2, y: y + d * 0.25, z: z + h, w: Math.min(2.2, w * 0.3), d: 1, h: 0.35 };
      parts.push(<Box key="fan" b={fb} t={WHITE} />);
      for (let i = 0; i < 2; i += 1) {
        parts.push(<polygon key={`fc${i}`} fill="#6c7a96" points={pts(circle([fb.x + 0.55 + i * 1.05, fb.y + 0.5, fb.z + 0.36], 'z', 0.36, 18))} />);
      }
      for (let i = 0; i < 4; i += 1) {
        parts.push(<Poly key={`vent${i}`} fill="rgba(255,255,255,0.55)" p={onTop(b, w * 0.55 + i * 0.32, d * 0.45, 0.14, d * 0.35)} />);
      }
    }
  } else {
    // Diente de sierra: prismas con la cara vidriada al frente izquierdo.
    const n = Math.max(2, Math.round(w / 2.2));
    const step = w / n;
    for (let i = 0; i < n; i += 1) {
      const x0 = x + i * step;
      const zz = z + h;
      const back: Pt[] = [P(x0, y, zz), P(x0 + step, y, zz), P(x0 + step, y + d, zz), P(x0, y + d, zz)];
      parts.push(<Poly key={`sb${i}`} fill={t.top} p={back} stroke="rgba(11,23,56,0.15)" sw={0.8} />);
      const glass: Pt[] = [P(x0 + step, y, zz), P(x0 + step, y + d, zz), P(x0 + step, y + d, zz + 1.1), P(x0 + step, y, zz + 1.1)];
      const slope: Pt[] = [P(x0, y, zz), P(x0 + step, y, zz + 1.1), P(x0 + step, y + d, zz + 1.1), P(x0, y + d, zz)];
      parts.push(<Poly key={`ss${i}`} fill={shade('#4f86ff', 0.12)} p={slope} stroke="rgba(11,23,56,0.15)" sw={0.8} />);
      parts.push(<Poly key={`sg${i}`} fill="#bcd3ff" p={glass} stroke="rgba(11,23,56,0.2)" sw={0.8} />);
      const side: Pt[] = [P(x0, y + d, zz), P(x0 + step, y + d, zz), P(x0 + step, y + d, zz + 1.1)];
      parts.push(<Poly key={`sd${i}`} fill={t.left} p={side} stroke="rgba(11,23,56,0.15)" sw={0.8} />);
    }
  }
  if (sign) {
    parts.push(<Poly key="sg" fill="#ffffff" p={onLeft(b, w - 2.6, h - 0.95 + 0.0, 2.1, 0.0)} />);
  }
  return <g>{parts}</g>;
}

/** Chimenea con humo animado. */
export function Chimney({ x, y, h, f }: { x: number; y: number; h: number; f: number }) {
  const puffs: ReactNode[] = [];
  for (let i = 0; i < 4; i += 1) {
    const k = ((f / 70 + i / 4) % 1 + 1) % 1;
    const [sx, sy] = P(x + 0.35, y + 0.35, h + 0.3 + k * 3.2);
    puffs.push(<circle key={i} cx={sx + k * 18} cy={sy} fill="#ffffff" opacity={(1 - k) * 0.75} r={6 + k * 16} />);
  }
  return (
    <g>
      <Box b={{ x, y, w: 0.7, d: 0.7, h }} t={STEEL} />
      <Poly fill={AZUL} p={onLeft({ x, y, w: 0.7, d: 0.7, h }, 0, h - 0.7, 0.7, 0.35)} />
      <Poly fill={shade(AZUL, -0.2)} p={onRight({ x, y, w: 0.7, d: 0.7, h }, 0, h - 0.7, 0.7, 0.35)} />
      {puffs}
    </g>
  );
}

/** Silo de polímero (cilindro vertical con tapa cónica). */
export function Silo({ x, y, r = 1.1, h = 4.2 }: { x: number; y: number; r?: number; h?: number }) {
  const top = circle([x, y, h], 'z', r);
  const apex = P(x, y, h + 0.9);
  return (
    <g>
      <Shadow d={r * 2} w={r * 2} x={x - r} y={y - r} k={0.4} />
      <Cylinder axis="z" body="#e9eff9" c={[x, y, 0.2]} cap="#ffffff" len={h - 0.2} r={r} stripes={3} stripeColor="#c9d7ef" />
      <polygon fill="#d5e0f3" points={pts(hull([...top, apex]))} stroke="rgba(11,23,56,0.18)" strokeWidth={0.8} />
      <Poly fill={AZUL} p={[P(x - r * 0.7, y + r * 0.7, h * 0.55), P(x + r * 0.15, y + r, h * 0.55), P(x + r * 0.15, y + r, h * 0.55 + 0.4), P(x - r * 0.7, y + r * 0.7, h * 0.55 + 0.4)]} />
      {/* Patas */}
      <Box b={{ x: x - 0.1, y: y + r - 0.2, w: 0.2, d: 0.2, h: 0.3 }} t={STEEL} />
    </g>
  );
}

/* --------------------------------------------------------- productos */

/** Big Bag sobre pallet: bolsón blanco con faja azul y cuatro manijas. */
export function BigBag({ x, y, z = 0, s = 1, pallet = true }: { x: number; y: number; z?: number; s?: number; pallet?: boolean }) {
  const w = 1.15 * s;
  const ph = pallet ? 0.16 * s : 0;
  const bag = { x, y, z: z + ph, w, d: w, h: 1.25 * s };
  const loops: ReactNode[] = [];
  const corners: [number, number][] = [
    [x + 0.18 * s, y + 0.18 * s],
    [x + w - 0.18 * s, y + 0.18 * s],
    [x + w - 0.18 * s, y + w - 0.18 * s],
    [x + 0.18 * s, y + w - 0.18 * s],
  ];
  corners.forEach(([cx, cy], i) => {
    const a = P(cx - 0.12 * s, cy, bag.z + bag.h);
    const m = P(cx, cy, bag.z + bag.h + 0.35 * s);
    const b = P(cx + 0.12 * s, cy, bag.z + bag.h);
    loops.push(<path key={i} d={`M${a[0]} ${a[1]} Q${m[0]} ${m[1] - 6 * s} ${b[0]} ${b[1]}`} fill="none" stroke={AZUL} strokeLinecap="round" strokeWidth={3 * s} />);
  });
  return (
    <g>
      <Shadow d={w} w={w} x={x} y={y} k={0.15} o={0.12} />
      {pallet ? <Box b={{ x: x - 0.05, y: y - 0.05, z, w: w + 0.1, d: w + 0.1, h: ph }} t={tone('#c79a62', 0.15, -0.2)} /> : null}
      <Box b={bag} t={WHITE} />
      <Poly fill={AZUL} opacity={0.9} p={onLeft(bag, 0, bag.h * 0.42, w, bag.h * 0.12)} />
      <Poly fill={shade(AZUL, -0.2)} opacity={0.9} p={onRight(bag, 0, bag.h * 0.42, w, bag.h * 0.12)} />
      <Poly fill={AZUL} opacity={0.75} p={onLeft(bag, w * 0.38, bag.h * 0.62, w * 0.24, bag.h * 0.2)} />
      {loops}
    </g>
  );
}

/** Pila de sacos de polipropileno sobre pallet. */
export function SackStack({ x, y, z = 0, rows = 4, s = 1, pallet = true }: { x: number; y: number; z?: number; rows?: number; s?: number; pallet?: boolean }) {
  const items: ReactNode[] = [];
  const ph = pallet ? 0.16 * s : 0;
  if (pallet) items.push(<Box key="p" b={{ x, y, z, w: 1.5 * s, d: 1.1 * s, h: ph }} t={tone('#c79a62', 0.15, -0.2)} />);
  for (let i = 0; i < rows; i += 1) {
    const off = i % 2 ? 0.06 * s : 0;
    const b = { x: x + 0.04 * s + off, y: y + 0.04 * s, z: z + ph + i * 0.26 * s, w: 1.42 * s - off, d: 1.02 * s, h: 0.24 * s };
    items.push(<Box key={i} b={b} t={{ top: '#f7f9fe', left: '#e3eaf7', right: '#c6d3ea' }} />);
    items.push(<Poly key={`s${i}`} fill={AZUL} opacity={0.8} p={onLeft(b, b.w * 0.2, 0.06 * s, b.w * 0.6, 0.06 * s)} />);
  }
  return (
    <g>
      <Shadow d={1.1 * s} w={1.5 * s} x={x} y={y} k={0.15} o={0.12} />
      {items}
    </g>
  );
}

/** Rollo de tela de rafia acostado (eje x): bandas azules en los bordes y espiras en la tapa. */
export function FabricRoll({ x, y, z = 0, s = 1, spin = 0 }: { x: number; y: number; z?: number; s?: number; spin?: number }) {
  const r = 0.55 * s;
  const len = 1.9 * s;
  const cz = z + r;
  const band = (t: number, key: string) => {
    const arc: Pt[] = [];
    for (let j = 0; j <= 24; j += 1) {
      const ang = -0.96 + (j / 24) * 3.49;
      arc.push(P(x + len * t, y + Math.cos(ang) * r * 1.003, cz + Math.sin(ang) * r * 1.003));
    }
    return <polyline key={key} fill="none" points={pts(arc)} stroke={AZUL} strokeOpacity={0.85} strokeWidth={4.5 * s} />;
  };
  const rings = [0.45, 0.6, 0.75, 0.9].map((k, i) => (
    <polygon key={k} fill="none" opacity={0.7} points={pts(circle([x + len + 0.005, y, cz], 'x', r * k, 28, spin * (i + 1)))} stroke="#cbd7ee" strokeWidth={1.2} />
  ));
  return (
    <g>
      <Shadow d={r * 2} w={len} x={x} y={y - r} k={0.1} o={0.12} />
      <Cylinder axis="x" body="#e7eefb" c={[x, y, cz]} cap="#ffffff" len={len} r={r} />
      {/* Brillo a lo largo del rollo */}
      <polygon fill="#ffffff" opacity={0.7} points={pts([P(x + 0.05, y - r * 0.2, cz + r * 0.95), P(x + len - 0.05, y - r * 0.2, cz + r * 0.95), P(x + len - 0.05, y + r * 0.25, cz + r * 0.92), P(x + 0.05, y + r * 0.25, cz + r * 0.92)])} />
      {band(0.1, 'a')}
      {band(0.9, 'b')}
      {rings}
      <polygon fill="#9aa9c4" points={pts(circle([x + len + 0.01, y, cz], 'x', r * 0.28))} />
      <polygon fill="#5d6b88" points={pts(circle([x + len + 0.012, y, cz], 'x', r * 0.14))} />
    </g>
  );
}

/** Bobina de hilo (cilindro vertical con núcleo). */
export function Bobbin({ x, y, z = 0, s = 1 }: { x: number; y: number; z?: number; s?: number }) {
  const r = 0.36 * s;
  return (
    <g>
      <Cylinder axis="z" body={shade(AZUL, 0.35)} c={[x, y, z]} cap={shade(AZUL, 0.55)} core="#ffffff" len={0.7 * s} r={r} stripeColor={shade(AZUL, 0.1)} stripes={3} />
    </g>
  );
}

/** Bolsa de pellets / insumos (saco cerrado). */
export function PelletBag({ x, y, z = 0, s = 1 }: { x: number; y: number; z?: number; s?: number }) {
  const b = { x, y, z, w: 0.9 * s, d: 0.6 * s, h: 0.32 * s };
  return (
    <g>
      <Box b={b} t={{ top: '#ffffff', left: '#dfe8f8', right: '#bfcde8' }} />
      <Poly fill={NAVY} opacity={0.7} p={onTop(b, 0.25 * s, 0.15 * s, 0.4 * s, 0.3 * s)} />
    </g>
  );
}

/* ------------------------------------------------------------ máquinas */

/** Telar / extrusora: bancada, rodillos y rollo que se forma girando. */
export function Machine({ x, y, f }: { x: number; y: number; f: number }) {
  const base = { x, y, w: 3.2, d: 1.6, h: 0.9 };
  const head = { x: x + 0.2, y: y + 0.2, z: 0.9, w: 1.1, d: 1.2, h: 1.0 };
  const blink = Math.sin(f / 5) > 0 ? '#3ddc97' : '#1f8f63';
  return (
    <g>
      <Shadow d={base.d} w={base.w} x={x} y={y} k={0.3} />
      <Box b={base} t={DARKBLUE} />
      <Poly fill="rgba(255,255,255,0.15)" p={onLeft(base, 0.3, 0.25, 2.6, 0.08)} />
      <Box b={head} t={BLUE} />
      <Poly fill="#bcd3ff" p={onLeft(head, 0.15, 0.45, 0.8, 0.35)} />
      <circle cx={P(head.x + 0.9, head.y + head.d, 1.75)[0]} cy={P(head.x + 0.9, head.y + head.d, 1.75)[1]} fill={blink} r={3.5} />
      {/* Lámina que corre hacia el rollo */}
      <Poly fill="#f4f7fd" p={[P(x + 1.3, y + 0.35, 1.15), P(x + 2.45, y + 0.35, 1.25), P(x + 2.45, y + 1.25, 1.25), P(x + 1.3, y + 1.25, 1.15)]} opacity={0.95} />
      {[0, 1, 2, 3].map((i) => {
        const k = ((f / 18 + i / 4) % 1 + 1) % 1;
        return <Poly key={i} fill={AZUL} opacity={0.35} p={[P(x + 1.3 + k * 1.1, y + 0.35, 1.16 + k * 0.1), P(x + 1.36 + k * 1.1, y + 0.35, 1.16 + k * 0.1), P(x + 1.36 + k * 1.1, y + 1.25, 1.16 + k * 0.1), P(x + 1.3 + k * 1.1, y + 1.25, 1.16 + k * 0.1)]} />;
      })}
      <Cylinder axis="y" body="#eef3fc" c={[x + 2.75, y + 0.25, 1.35]} cap="#ffffff" core="#9aa9c4" len={1.1} r={0.48} spin={-f / 40} stripeColor="#4f86ff" stripes={4} />
    </g>
  );
}

/** Cinta transportadora con sacos que avanzan a lo largo de x. */
export function Conveyor({ x, y, len, f, kind = 'sack' }: { x: number; y: number; len: number; f: number; kind?: 'sack' | 'bobbin' }) {
  const belt = { x, y, z: 0.55, w: len, d: 0.8, h: 0.12 };
  const items: ReactNode[] = [];
  const n = Math.floor(len / 1.3);
  for (let i = 0; i < n; i += 1) {
    const k = ((f / 90 + i / n) % 1 + 1) % 1;
    const xx = x + k * (len - 0.8);
    items.push(
      kind === 'sack' ? (
        <g key={i}>
          <Box b={{ x: xx, y: y + 0.12, z: 0.67, w: 0.75, d: 0.56, h: 0.2 }} t={{ top: '#f7f9fe', left: '#e3eaf7', right: '#c6d3ea' }} />
          <Poly fill={AZUL} opacity={0.8} p={onLeft({ x: xx, y: y + 0.12, z: 0.67, w: 0.75, d: 0.56, h: 0.2 }, 0.15, 0.06, 0.45, 0.05)} />
        </g>
      ) : (
        <Bobbin key={i} s={0.85} x={xx + 0.35} y={y + 0.4} z={0.67} />
      ),
    );
  }
  return (
    <g>
      <Shadow d={0.8} w={len} x={x} y={y} k={0.2} o={0.1} />
      {[0.2, len - 0.4].map((u) => (
        <Box key={u} b={{ x: x + u, y: y + 0.1, w: 0.2, d: 0.6, h: 0.55 }} t={STEEL} />
      ))}
      <Box b={belt} t={{ top: '#3a4a6b', left: '#26344f', right: '#1b263b' }} />
      {items}
    </g>
  );
}

/* ---------------------------------------------------------- vehículos */

/** Camión con semirremolque. dir 'x' avanza hacia +x, 'y' hacia +y. */
export function Truck({ x, y, dir = 'x', s = 1, color = AZUL }: { x: number; y: number; dir?: 'x' | 'y'; s?: number; color?: string }) {
  const T = tone(color, 0.2, -0.22);
  const L = 3.2 * s;
  const W = 1.1 * s;
  if (dir === 'x') {
    const trailer = { x, y, z: 0.3 * s, w: L, d: W, h: 1.25 * s };
    const cab = { x: x + L + 0.1 * s, y, z: 0.25 * s, w: 0.95 * s, d: W, h: 1.05 * s };
    return (
      <g>
        <Shadow d={W} w={L + 1.1 * s} x={x} y={y} k={0.2} o={0.16} />
        <Box b={trailer} t={WHITE} />
        <Poly fill={AZUL} opacity={0.85} p={onLeft(trailer, 0.3, 0.45 * s, L - 0.6, 0.14 * s)} />
        <Box b={cab} t={T} />
        <Poly fill="#0d1d44" p={onRight(cab, 0.12 * s, 0.5 * s, W - 0.24 * s, 0.4 * s)} />
        {[0.5, L - 0.6, L + 0.6].map((u) => (
          <polygon key={u} fill="#1a2238" points={pts(circle([x + u * 1, y + W + 0.01, 0.28 * s], 'y', 0.24 * s, 14))} />
        ))}
      </g>
    );
  }
  const trailer = { x, y, z: 0.3 * s, w: W, d: L, h: 1.25 * s };
  const cab = { x, y: y + L + 0.1 * s, z: 0.25 * s, w: W, d: 0.95 * s, h: 1.05 * s };
  return (
    <g>
      <Shadow d={L + 1.1 * s} w={W} x={x} y={y} k={0.2} o={0.16} />
      <Box b={trailer} t={WHITE} />
      <Poly fill={AZUL} opacity={0.85} p={onRight(trailer, 0.3, 0.45 * s, L - 0.6, 0.14 * s)} />
      <Box b={cab} t={T} />
      <Poly fill="#0d1d44" p={onLeft(cab, 0.12 * s, 0.5 * s, W - 0.24 * s, 0.4 * s)} />
      {[0.5, L - 0.6, L + 0.6].map((u) => (
        <polygon key={u} fill="#1a2238" points={pts(circle([x + W + 0.01, y + u, 0.28 * s], 'x', 0.24 * s, 14))} />
      ))}
    </g>
  );
}

/** Autoelevador con un pallet de sacos. */
export function Forklift({ x, y, load = true }: { x: number; y: number; load?: boolean }) {
  const body = { x, y, z: 0.15, w: 1.1, d: 0.8, h: 0.6 };
  const roof = { x: x + 0.1, y, z: 1.35, w: 0.7, d: 0.8, h: 0.08 };
  return (
    <g>
      <Shadow d={0.8} w={1.8} x={x} y={y} k={0.1} o={0.14} />
      <Box b={body} t={tone('#ff4d6d', 0.15, -0.2)} />
      {[0.15, 0.7].map((u) => (
        <Box key={u} b={{ x: x + u, y: y + 0.05, z: 0.75, w: 0.06, d: 0.06, h: 0.6 }} t={DARKBLUE} />
      ))}
      <Box b={roof} t={DARKBLUE} />
      <Box b={{ x: x + 1.12, y: y + 0.1, z: 0.1, w: 0.08, d: 0.6, h: 1.1 }} t={DARKBLUE} />
      {load ? <SackStack rows={2} s={0.55} x={x + 1.25} y={y + 0.1} z={0.15} /> : null}
    </g>
  );
}

/* ------------------------------------------------------------- personas */

/** Persona estilizada de pie. `shirt` es el color de la ropa. */
export function Person({ x, y, z = 0, shirt = AZUL, tablet = false, s = 1 }: { x: number; y: number; z?: number; shirt?: string; tablet?: boolean; s?: number }) {
  const legs = { x, y, z, w: 0.34 * s, d: 0.26 * s, h: 0.75 * s };
  const torso = { x: x - 0.04 * s, y: y - 0.02 * s, z: z + 0.75 * s, w: 0.42 * s, d: 0.3 * s, h: 0.62 * s };
  const head = P(x + 0.17 * s, y + 0.13 * s, z + 1.62 * s);
  return (
    <g>
      <Shadow d={0.3 * s} w={0.4 * s} x={x} y={y} k={0.08} o={0.18} />
      <Box b={legs} t={DARKBLUE} />
      <Box b={torso} t={tone(shirt, 0.15, -0.2)} />
      <circle cx={head[0]} cy={head[1]} fill="#f1c6a5" r={7.5 * s} />
      <path d={`M${head[0] - 7.5 * s} ${head[1] - 1 * s} a ${7.5 * s} ${7.5 * s} 0 0 1 ${15 * s} 0 Z`} fill="#3a2a22" />
      {tablet ? <Box b={{ x: x + 0.4 * s, y: y + 0.3 * s, z: z + 1.05 * s, w: 0.36 * s, d: 0.04 * s, h: 0.26 * s }} t={{ top: '#ffffff', left: '#9fc0ff', right: '#0d1d44' }} /> : null}
    </g>
  );
}

/** Persona sentada, de espaldas al observador, mirando hacia -y. */
export function SeatedPerson({ x, y, shirt = AZUL }: { x: number; y: number; shirt?: string }) {
  const chair = { x: x - 0.1, y: y, z: 0, w: 0.6, d: 0.55, h: 0.48 };
  const back = { x: x - 0.1, y: y + 0.5, z: 0.48, w: 0.6, d: 0.1, h: 0.6 };
  const torso = { x: x, y: y + 0.1, z: 0.5, w: 0.42, d: 0.32, h: 0.62 };
  const head = P(x + 0.21, y + 0.24, 1.36);
  return (
    <g>
      <Box b={chair} t={DARKBLUE} />
      <Box b={torso} t={tone(shirt, 0.15, -0.2)} />
      <circle cx={head[0]} cy={head[1]} fill="#3a2a22" r={7.5} />
      <Box b={back} t={DARKBLUE} />
    </g>
  );
}

/* --------------------------------------------------------------- entorno */

export function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const c = P(x, y, 1.1 * s);
  return (
    <g>
      <Shadow d={0.5 * s} w={0.5 * s} x={x - 0.25 * s} y={y - 0.25 * s} k={0.25} o={0.1} />
      <Box b={{ x: x - 0.06, y: y - 0.06, w: 0.12, d: 0.12, h: 0.7 * s }} t={tone('#8a6a4a', 0.1, -0.2)} />
      <circle cx={c[0]} cy={c[1]} fill="#7fb2ff" r={15 * s} />
      <circle cx={c[0] - 4 * s} cy={c[1] - 5 * s} fill="#a9caff" r={8 * s} />
    </g>
  );
}

/** Contenedor de transporte con nervaduras. */
export function Container({ x, y, z = 0, dir = 'x', t = WHITE }: { x: number; y: number; z?: number; dir?: 'x' | 'y'; t?: Tone }) {
  const b = dir === 'x' ? { x, y, z, w: 3, d: 1.2, h: 1.2 } : { x, y, z, w: 1.2, d: 3, h: 1.2 };
  const ribs: ReactNode[] = [];
  const along = dir === 'x' ? b.w : b.d;
  for (let u = 0.2; u < along - 0.1; u += 0.22) {
    ribs.push(<Poly key={u} fill="rgba(11,23,56,0.08)" p={dir === 'x' ? onLeft(b, u, 0.05, 0.05, b.h - 0.1) : onRight(b, u, 0.05, 0.05, b.h - 0.1)} />);
  }
  return (
    <g>
      <Shadow d={b.d} w={b.w} x={x} y={y} k={0.2} o={0.12} />
      <Box b={b} t={t} />
      {ribs}
    </g>
  );
}
