import type { ReactNode } from 'react';
import { P, type Pt, circle, groundPath, polyline, pts, shade } from './iso';
import {
  AZUL,
  BigBag,
  BLUE,
  Bobbin,
  Box,
  Building,
  Chimney,
  Container,
  Conveyor,
  DARKBLUE,
  FabricRoll,
  Forklift,
  Machine,
  NAVY,
  PelletBag,
  Person,
  Poly,
  SackStack,
  SeatedPerson,
  Silo,
  STEEL,
  Tree,
  Truck,
  WHITE,
  tone,
} from './objetos';

/* ===================================================================== */
/* Tiempos (fotogramas a 30 fps)                                          */
/* ===================================================================== */

export const FPS = 30;
export const T = {
  s1: [0, 120],
  s2: [120, 270],
  s3: [270, 420],
  s4: [420, 600],
  s5: [600, 780],
  s6: [780, 900],
} as const;

/* ===================================================================== */
/* Lugares del mundo                                                      */
/* ===================================================================== */

/** Nodo central: el cruce de rutas donde se encuentra todo (ATAR). */
export const HUB: [number, number] = [18.8, 15.8];

/** Puntos de salida de cada empresa hacia la ruta y su recorrido hasta el nodo. */
const ROUTES: Record<string, [number, number][]> = {
  comprador: [[12.6, 23.4], [18.8, 23.4], HUB],
  fabricante: [[27.5, 12.9], [27.5, 15.8], HUB],
  bigbags: [[24.6, 19.2], [24.6, 15.8], HUB],
  insumos: [[11.6, 11.4], [11.6, 15.8], HUB],
  distribuidor: [[34.5, 19.2], [34.5, 15.8], HUB],
  deposito: [[3.5, 36], [3.5, 31.5], [18.8, 31.5], [18.8, 23.4], HUB],
  norte: [[24.5, -4.5], [18.8, -4.5], HUB],
  este: [[45, 9.5], [45, 15.8], HUB],
};

export const SITE_ANCHOR: Record<string, [number, number, number]> = {
  comprador: [11.6, 23.6, 3.6],
  fabricante: [29.5, 8.5, 5.4],
  bigbags: [25.5, 22.5, 4.2],
  insumos: [9.5, 8.5, 6],
  distribuidor: [35, 22.5, 4.4],
  deposito: [2, 38, 3.4],
};

/** Recorrido de un lugar al nodo (en pantalla). */
export const routeTo = (site: string) => groundPath(ROUTES[site]);
/** Recorrido entre dos lugares pasando por el nodo. */
export const routeBetween = (a: string, b: string) => groundPath([...ROUTES[a], ...[...ROUTES[b]].reverse().slice(1)]);

/* ===================================================================== */
/* Orden de dibujo                                                        */
/* ===================================================================== */

type Item = { x: number; y: number; w: number; d: number; node: ReactNode };

/** Pintor isométrico: dibuja primero lo que está detrás (orden topológico por huella). */
function sortItems(items: Item[]) {
  const n = items.length;
  const behind = (a: Item, b: Item) => a.x + a.w <= b.x + 0.001 || a.y + a.d <= b.y + 0.001;
  const indeg = new Array(n).fill(0);
  const edges: number[][] = items.map(() => []);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const ij = behind(items[i], items[j]);
      const ji = behind(items[j], items[i]);
      if (ij && !ji) {
        edges[i].push(j);
        indeg[j] += 1;
      } else if (ij && ji && i < j) {
        // Ambiguo: decide la suma de coordenadas.
        const a = items[i].x + items[i].w / 2 + items[i].y + items[i].d / 2;
        const b = items[j].x + items[j].w / 2 + items[j].y + items[j].d / 2;
        if (a <= b) {
          edges[i].push(j);
          indeg[j] += 1;
        } else {
          edges[j].push(i);
          indeg[i] += 1;
        }
      }
    }
  }
  const order: number[] = [];
  const queue = items.map((_, i) => i).filter((i) => indeg[i] === 0);
  queue.sort((a, b) => items[a].x + items[a].y - (items[b].x + items[b].y));
  while (queue.length) {
    const i = queue.shift() as number;
    order.push(i);
    for (const j of edges[i]) {
      indeg[j] -= 1;
      if (indeg[j] === 0) queue.push(j);
    }
  }
  // Si hubo un ciclo, se agrega lo que falte por suma de coordenadas.
  if (order.length < n) {
    const rest = items.map((_, i) => i).filter((i) => !order.includes(i));
    rest.sort((a, b) => items[a].x + items[a].y - (items[b].x + items[b].y));
    order.push(...rest);
  }
  return order.map((i) => items[i].node);
}

/* ===================================================================== */
/* Piso                                                                   */
/* ===================================================================== */

const G0 = -26;
const G1 = 64;

function Ground() {
  const lines: ReactNode[] = [];
  for (let i = G0; i <= G1; i += 2) {
    const a = P(i, G0);
    const b = P(i, G1);
    const c = P(G0, i);
    const d = P(G1, i);
    lines.push(<line key={`a${i}`} stroke="#cddbf5" strokeWidth={1} x1={a[0]} x2={b[0]} y1={a[1]} y2={b[1]} />);
    lines.push(<line key={`b${i}`} stroke="#cddbf5" strokeWidth={1} x1={c[0]} x2={d[0]} y1={c[1]} y2={d[1]} />);
  }
  const road = (x0: number, y0: number, x1: number, y1: number) => <Poly fill="#c2d3f2" p={[P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]} />;
  const dash = (path: [number, number][]) => {
    const pl = groundPath(path, 0.01);
    return <path d={pl.d} fill="none" stroke="#ffffff" strokeDasharray="14 14" strokeOpacity={0.9} strokeWidth={2} />;
  };
  return (
    <g>
      <Poly fill="#e2ebfc" p={[P(G0, G0), P(G1, G0), P(G1, G1), P(G0, G1)]} />
      {lines}
      {/* Rutas principales */}
      {road(G0, 15, G1, 16.6)}
      {road(18, G0, 19.6, G1)}
      {road(G0, 31, 18, 32.6)}
      {road(2.7, 31, 4.3, 40)}
      {road(18, -5.3, 26, -3.7)}
      {road(44.2, 4, 45.8, 15)}
      {dash([[G0, 15.8], [G1, 15.8]])}
      {dash([[18.8, G0], [18.8, G1]])}
      {dash([[G0, 31.8], [18, 31.8]])}
      {/* Accesos de cada empresa */}
      {road(12, 22.9, 18, 24)}
      {road(27, 12.5, 28, 15)}
      {road(24.1, 16.6, 25.1, 19.5)}
      {road(11.1, 11, 12.1, 15)}
      {road(34, 16.6, 35, 19.5)}
    </g>
  );
}

/** Plataforma de cada predio. */
const Plot = ({ x, y, w, d }: { x: number; y: number; w: number; d: number }) => (
  <g>
    <Box b={{ x, y, w, d, h: 0.14 }} edge={false} t={{ top: '#f3f7fe', left: '#d4e0f6', right: '#bccde9' }} />
    <Poly fill="none" p={[P(x + 0.25, y + 0.25, 0.15), P(x + w - 0.25, y + 0.25, 0.15), P(x + w - 0.25, y + d - 0.25, 0.15), P(x + 0.25, y + d - 0.25, 0.15)]} stroke="#dbe5f7" sw={1.4} />
  </g>
);

/** Nodo ATAR en el cruce de rutas; `glow` 0..1. */
function Hub({ glow, f }: { glow: number; f: number }) {
  const [hx, hy] = HUB;
  const ring = (r: number, o: number, w: number, color = AZUL) => (
    <polygon fill="none" opacity={o} points={pts(circle([hx, hy, 0.05], 'z', r, 48))} stroke={color} strokeWidth={w} />
  );
  const pulse = (f % 60) / 60;
  return (
    <g>
      <polygon fill="#f7faff" points={pts(circle([hx, hy, 0.03], 'z', 2.4, 48))} stroke="#c8d8f5" strokeWidth={2} />
      {ring(2.1, 0.35 + glow * 0.55, 3)}
      {ring(1.5, 0.25 + glow * 0.4, 1.5)}
      {glow > 0.05 ? ring(2.2 + pulse * 2.6, (1 - pulse) * glow * 0.8, 3, '#4f86ff') : null}
      {glow > 0.05 ? ring(2.2 + ((pulse + 0.5) % 1) * 2.6, (1 - ((pulse + 0.5) % 1)) * glow * 0.6, 2, '#4f86ff') : null}
    </g>
  );
}

/** Columna del nodo (va en el orden de dibujo con el resto). */
function HubBeacon({ glow }: { glow: number }) {
  const [hx, hy] = HUB;
  const top = P(hx, hy, 2.1);
  return (
    <g>
      <Box b={{ x: hx - 0.35, y: hy - 0.35, w: 0.7, d: 0.7, h: 1.6 }} t={{ top: '#ffffff', left: '#e6edf9', right: '#c7d4ec' }} />
      <circle cx={top[0]} cy={top[1]} fill="#4f86ff" opacity={0.25 + glow * 0.5} r={22 + glow * 14} />
      <circle cx={top[0]} cy={top[1]} fill={AZUL} r={11} />
      <circle cx={top[0]} cy={top[1]} fill="#ffffff" opacity={0.6 + glow * 0.4} r={5} />
    </g>
  );
}

/* ===================================================================== */
/* Conexiones                                                             */
/* ===================================================================== */

/** Línea luminosa que se dibuja de 0 a `p`. */
export function Link({ path, p, o = 1, pulse }: { path: ReturnType<typeof polyline>; p: number; o?: number; pulse?: number }) {
  if (p <= 0 || o <= 0) return null;
  const common = { d: path.d, fill: 'none', pathLength: 1, strokeDasharray: '1 1', strokeDashoffset: 1 - p, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, vectorEffect: 'non-scaling-stroke' as const };
  const dot = pulse !== undefined && p >= 1 ? path.at(pulse) : null;
  return (
    <g opacity={o}>
      <path {...common} stroke="#4f86ff" strokeOpacity={0.18} strokeWidth={18} />
      <path {...common} stroke="#3b74ff" strokeOpacity={0.35} strokeWidth={8} />
      <path {...common} stroke={AZUL} strokeWidth={3.5} />
      <path {...common} stroke="#dfe9ff" strokeWidth={1.2} />
      {dot ? (
        <g>
          <circle cx={dot[0]} cy={dot[1]} fill="#4f86ff" opacity={0.35} r={16} />
          <circle cx={dot[0]} cy={dot[1]} fill="#ffffff" r={6} stroke={AZUL} strokeWidth={3} />
        </g>
      ) : null}
    </g>
  );
}

/** Tramo cortado: la industria sin integrar (escena 1). */
function BrokenLink({ path, o }: { path: ReturnType<typeof polyline>; o: number }) {
  if (o <= 0) return null;
  const part = path.list.slice(0, 2);
  const a = part[0];
  const b = part[1];
  const mid: Pt = [a[0] + (b[0] - a[0]) * 0.75, a[1] + (b[1] - a[1]) * 0.75];
  return (
    <g opacity={o}>
      <path d={`M${a[0]} ${a[1]} L${mid[0]} ${mid[1]}`} fill="none" stroke="#7d93bd" strokeDasharray="10 12" strokeLinecap="round" strokeWidth={5} vectorEffect="non-scaling-stroke" />
      <g transform={`translate(${mid[0]} ${mid[1]})`}><circle cx={0} cy={0} fill="#ffffff" r={13} stroke="#7d93bd" strokeWidth={3} /><path d="M-5 -5 L5 5 M5 -5 L-5 5" stroke="#7d93bd" strokeLinecap="round" strokeWidth={3} /></g>
    </g>
  );
}

/* ===================================================================== */
/* Mundo                                                                  */
/* ===================================================================== */

export type WorldState = {
  f: number;
  /** Escala actual de la cámara (para los elementos que no deben agrandarse). */
  s: number;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const cl = (v: number) => Math.max(0, Math.min(1, v));
const pr = (f: number, a: number, b: number) => cl((f - a) / (b - a));
const eo = (t: number) => 1 - Math.pow(1 - t, 3);
const back = (t: number) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.70158;
  return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** Objeto que "sale" de un punto de pantalla (el monitor) hasta su lugar en el piso. */
function Emerge({ from, to, t, children }: { from: Pt; to: Pt; t: number; children: ReactNode }) {
  if (t <= 0) return null;
  const k = back(t);
  const dx = (from[0] - to[0]) * (1 - eo(t));
  const dy = (from[1] - to[1]) * (1 - eo(t)) - Math.sin(Math.PI * Math.min(1, t)) * 60;
  return (
    <g opacity={Math.min(1, t * 3)} transform={`translate(${dx} ${dy}) translate(${to[0]} ${to[1]}) scale(${k}) translate(${-to[0]} ${-to[1]})`}>
      {children}
    </g>
  );
}

export function World({ f }: WorldState) {
  const items: Item[] = [];
  const add = (x: number, y: number, w: number, d: number, node: ReactNode) => items.push({ x, y, w, d, node });

  // Movimiento: en la escena 1 todo está quieto; después la industria se mueve.
  const moving = f >= T.s2[0];
  const mf = Math.max(0, f - T.s2[0]);

  /* ---------------- COMPRADOR (oficina con corte + depósito) ---------------- */
  // Paredes del fondo de la oficina.
  add(8.8, 20.6, 5.4, 0.2, (
    <g>
      <Box b={{ x: 8.8, y: 20.6, w: 5.4, d: 0.2, h: 2.9 }} t={{ top: '#ffffff', left: '#f4f7fd', right: '#d9e3f4' }} />
      <Poly fill="#cfe0ff" p={[P(9.6, 20.81, 1.0), P(13.4, 20.81, 1.0), P(13.4, 20.81, 2.4), P(9.6, 20.81, 2.4)]} />
      <Poly fill="#e9f1ff" opacity={0.7} p={[P(10.2, 20.82, 1.1), P(10.9, 20.82, 1.1), P(11.6, 20.82, 2.3), P(10.9, 20.82, 2.3)]} />
      <Poly fill="#ffffff" p={[P(11.45, 20.82, 1.0), P(11.55, 20.82, 1.0), P(11.55, 20.82, 2.4), P(11.45, 20.82, 2.4)]} />
    </g>
  ));
  add(8.6, 20.6, 0.2, 5.6, (
    <g>
      <Box b={{ x: 8.6, y: 20.6, w: 0.2, d: 5.6, h: 2.9 }} t={{ top: '#ffffff', left: '#d9e3f4', right: '#e9eff9' }} />
      <Poly fill={AZUL} p={[P(8.81, 22.4, 1.5), P(8.81, 24.6, 1.5), P(8.81, 24.6, 2.2), P(8.81, 22.4, 2.2)]} />
      <Poly fill="#ffffff" p={[P(8.82, 22.7, 1.75), P(8.82, 23.6, 1.75), P(8.82, 23.6, 1.95), P(8.82, 22.7, 1.95)]} />
    </g>
  ));
  // Escritorio, monitor y comprador.
  const monitor = { x: 10.7, y: 21.45, z: 0.82, w: 1.5, d: 0.12, h: 0.85 };
  add(10.2, 21.3, 2.4, 0.9, (
    <g>
      <Box b={{ x: 10.2, y: 21.3, z: 0, w: 2.4, d: 0.9, h: 0.78 }} t={{ top: '#ffffff', left: '#dfe7f5', right: '#c3d1ea' }} />
      <Box b={{ x: 11.3, y: 21.5, z: 0.78, w: 0.3, d: 0.1, h: 0.08 }} t={STEEL} />
      <Box b={monitor} t={{ top: '#2b3550', left: '#1a2238', right: '#121828' }} />
      <MonitorScreen f={f} m={monitor} />
    </g>
  ));
  add(11.1, 22.6, 0.6, 0.65, <SeatedPerson shirt={AZUL} x={11.2} y={22.65} />);
  // Plantas y estante con muestras.
  add(13.4, 21.1, 0.5, 0.5, <Tree s={0.6} x={13.65} y={21.35} />);
  
  // Productos que salen de la pantalla (escena 2).
  const screenPt = P(11.45, 21.6, 1.3);
  const e1 = pr(f, 192, 210);
  const e2 = pr(f, 200, 218);
  const e3 = pr(f, 208, 226);
  add(12.7, 24.7, 1.15, 1.15, <Emerge from={screenPt} t={e1} to={P(13.2, 25.2, 0.6)}><BigBag x={12.7} y={24.7} /></Emerge>);
  add(9.3, 24.6, 1.5, 1.1, <Emerge from={screenPt} t={e2} to={P(10.0, 25.1, 0.4)}><SackStack rows={4} x={9.3} y={24.6} /></Emerge>);
  add(12.4, 22.7, 1.65, 1.0, <Emerge from={screenPt} t={e3} to={P(13.2, 23.2, 0.4)}><FabricRoll s={0.85} x={12.4} y={23.2} /></Emerge>);

  // Depósito del comprador.
  add(3.4, 22.2, 4.6, 4.4, <Building d={4.4} doors={1} h={2.6} t={BLUE} w={4.6} x={3.4} y={22.2} />);
  add(3.6, 27.3, 1.2, 1.2, <BigBag x={3.6} y={27.3} />);
  add(5.2, 27.3, 1.2, 1.2, <BigBag x={5.2} y={27.3} />);
  add(6.8, 27.4, 1.5, 1.1, <SackStack rows={3} x={6.8} y={27.4} />);

  /* ---------------- FABRICANTE PRINCIPAL (telar, cinta, depósito) ---------------- */
  add(24.0, 2.6, 0.7, 0.7, <Chimney f={f} h={6.2} x={24.0} y={2.6} />);
  add(26.0, 2.6, 8.4, 5.6, <Building d={5.6} doors={2} fans={false} h={3.1} roof="saw" t={BLUE} w={8.4} x={26.0} y={2.6} />);
  add(21.4, 9.2, 3.7, 1.6, <Machine f={moving ? f : 0} x={21.4} y={9.2} />);
  add(25.8, 9.5, 5.2, 0.8, <Conveyor f={moving ? mf : 0} len={5.2} x={25.8} y={9.5} />);
  add(31.8, 9.3, 1.5, 1.1, <SackStack rows={5} x={31.8} y={9.3} />);
  add(33.6, 9.3, 1.5, 1.1, <SackStack rows={3} x={33.6} y={9.3} />);
  // Pallet de bobinas.
  add(31.9, 11.0, 2.2, 1.4, (
    <g>
      <Box b={{ x: 31.9, y: 11.0, w: 2.2, d: 1.4, h: 0.16 }} t={tone('#c79a62', 0.15, -0.2)} />
      {[0, 1, 2].map((i) => [0, 1].map((j) => <Bobbin key={`${i}${j}`} x={32.35 + i * 0.68} y={11.4 + j * 0.62} z={0.16} />))}
    </g>
  ));
  add(21.6, 11.4, 2.0, 1.1, <FabricRoll x={21.6} y={11.95} />);
  add(23.9, 11.4, 0.45, 0.35, <Person shirt="#ffffff" tablet x={23.9} y={11.4} />);
  // Autoelevador que va y viene.
  const fk = moving ? (Math.sin(mf / 40) + 1) / 2 : 0.2;
  const fkx = lerp(26.2, 29.2, fk);
  add(fkx, 11.6, 2.0, 0.8, <Forklift x={fkx} y={11.6} />);
  // Camión en el muelle lateral.
  add(35.0, 3.2, 1.1, 4.3, <Truck dir="y" x={35.0} y={3.2} />);

  /* ---------------- FÁBRICA DE BIG BAGS ---------------- */
  add(21.6, 18.6, 6.4, 4.2, <Building d={4.2} doors={2} h={2.7} t={BLUE} w={6.4} x={21.6} y={18.6} />);
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 2; j += 1) {
      const bx = 22.0 + i * 1.55;
      const by = 23.6 + j * 1.5;
      add(bx, by, 1.2, 1.2, <BigBag x={bx} y={by} />);
    }
  }
  add(27.1, 23.9, 0.45, 0.35, <Person shirt={AZUL} x={27.1} y={23.9} />);
  add(26.9, 25.3, 1.5, 1.1, <SackStack rows={2} x={26.9} y={25.3} />);

  /* ---------------- INSUMOS / POLÍMEROS ---------------- */
  [6.4, 9.0, 11.6].forEach((sx, i) => add(sx - 1.1, 2.6, 2.2, 2.2, <Silo key={i} x={sx} y={3.7} />));
  add(5.4, 6.6, 5.0, 3.6, <Building d={3.6} doors={1} h={2.3} t={tone('#2a5ed8', 0.2, -0.2)} w={5.0} x={5.4} y={6.6} />);
  add(11.2, 7.0, 1.6, 1.4, (
    <g>
      <Box b={{ x: 11.2, y: 7.0, w: 1.6, d: 1.4, h: 0.16 }} t={tone('#c79a62', 0.15, -0.2)} />
      {[0, 1, 2].map((k) => <PelletBag key={k} x={11.3 + (k % 2) * 0.05} y={7.2} z={0.16 + k * 0.32} />)}
    </g>
  ));
  add(11.3, 9.0, 1.6, 1.4, (
    <g>
      <Box b={{ x: 11.3, y: 9.0, w: 1.6, d: 1.4, h: 0.16 }} t={tone('#c79a62', 0.15, -0.2)} />
      {[0, 1].map((k) => <PelletBag key={k} x={11.4} y={9.2} z={0.16 + k * 0.32} />)}
    </g>
  ));

  /* ---------------- DISTRIBUIDOR / DEPÓSITO LOGÍSTICO ---------------- */
  add(30.4, 18.6, 8.6, 5.0, <Building d={5.0} doors={3} h={3.2} t={BLUE} w={8.6} x={30.4} y={18.6} />);
  add(31.1, 24.4, 1.1, 4.3, <Truck dir="y" x={31.1} y={24.4} />);
  add(33.0, 24.4, 1.1, 4.3, <Truck color={NAVY} dir="y" x={33.0} y={24.4} />);
  add(35.6, 24.6, 1.2, 3.0, <Container dir="y" x={35.6} y={24.6} />);
  add(37.1, 24.6, 1.2, 3.0, (
    <g>
      <Container dir="y" t={tone('#3f7bff', 0.2, -0.2)} x={37.1} y={24.6} />
      <Container dir="y" x={37.1} y={24.6} z={1.2} />
    </g>
  ));

  /* ---------------- DEPÓSITO LEJANO (para el plano general) ---------------- */
  add(-1.2, 35.6, 5.6, 4.6, <Building d={4.6} doors={2} h={2.6} t={tone('#3a6cf0', 0.2, -0.2)} w={5.6} x={-1.2} y={35.6} />);
  add(5.2, 37.0, 1.2, 1.2, <BigBag x={5.2} y={37.0} />);
  add(5.2, 38.6, 1.5, 1.1, <SackStack rows={3} x={5.2} y={38.6} />);
  // Fábrica del norte y del este (mundo más grande que el encuadre).
  add(25.0, -10.0, 6.0, 4.2, <Building d={4.2} doors={2} h={2.8} roof="saw" t={tone('#3a6cf0', 0.2, -0.2)} w={6.0} x={25.0} y={-10.0} />);
  add(22.0, -9.4, 0.7, 0.7, <Chimney f={f} h={5} x={22.0} y={-9.4} />);
  add(43.0, -1.6, 5.0, 4.4, <Building d={4.4} doors={2} h={2.6} t={tone('#3a6cf0', 0.2, -0.2)} w={5.0} x={43.0} y={-1.6} />);
  add(46.6, 4.0, 1.2, 1.2, <BigBag x={46.6} y={4.0} />);
  add(-8.0, 8.0, 5.0, 4.0, <Building d={4.0} doors={1} h={2.4} t={tone('#3a6cf0', 0.2, -0.2)} w={5.0} x={-8.0} y={8.0} />);
  add(40.0, 34.0, 6.0, 4.6, <Building d={4.6} doors={2} h={2.8} t={tone('#3a6cf0', 0.2, -0.2)} w={6.0} x={40.0} y={34.0} />);
  add(14.0, 40.0, 5.0, 4.0, <Building d={4.0} doors={2} h={2.4} t={tone('#3a6cf0', 0.2, -0.2)} w={5.0} x={14.0} y={40.0} />);
  add(27.0, 36.0, 3.0, 1.2, <Container dir="x" x={27.0} y={36.0} />);
  add(27.0, 37.6, 3.0, 1.2, <Container dir="x" t={tone('#3f7bff', 0.2, -0.2)} x={27.0} y={37.6} />);

  // Arboleda alrededor.
  const trees: [number, number][] = [
    [1, 13], [2.5, 12.2], [15.8, 3], [16.5, 9.5], [15.5, 27.5], [16.6, 19.5], [1.5, 19], [0.6, 28],
    [21, 29.5], [29.5, 29], [39.8, 13], [37, 1], [20.8, 1.2], [9, 30.2], [24, 33.5], [36, 31.5],
    [-3, 25], [-5, 16], [43, 22], [46, 18], [10, -2], [3, 2], [32, -4], [44, 28], [8, 36], [33, 41],
  ];
  trees.forEach(([tx, ty], i) => add(tx - 0.3, ty - 0.3, 0.6, 0.6, <Tree key={i} s={0.85 + (i % 3) * 0.12} x={tx} y={ty} />));

  /* ---------------- CAMIONES EN RUTA ---------------- */
  // Quietos en la escena 1 ("camiones detenidos"), en marcha desde la 2.
  const loop = (speed: number, offset: number, from: number, to: number) => {
    const span = to - from;
    return from + ((((moving ? mf : 0) * speed + offset) % span) + span) % span;
  };
  const t1 = loop(0.11, 4, -14, 52);
  add(t1, 15.2, 4.3, 1.1, <Truck dir="x" x={t1} y={15.2} />);
  const t2 = loop(0.1, 10, -14, 52);
  add(18.2, t2, 1.1, 4.3, <Truck color={NAVY} dir="y" x={18.2} y={t2} />);
  const t3 = loop(0.12, 40, -14, 52);
  add(t3, 15.2, 4.3, 1.1, <Truck color={NAVY} dir="x" x={t3} y={15.2} />);
  const t4 = loop(0.09, 2, -14, 30);
  add(t4, 31.2, 4.3, 1.1, <Truck dir="x" x={t4} y={31.2} />);

  add(HUB[0] - 0.35, HUB[1] - 0.35, 0.7, 0.7, <HubBeacon glow={hubGlow(f)} />);

  return (
    <g>
      <Ground />
      <Plot d={10.2} w={12.4} x={2.6} y={20.0} />
      <Plot d={11.6} w={15.6} x={20.8} y={1.6} />
      <Plot d={9.0} w={8.2} x={21.0} y={17.8} />
      <Plot d={10.4} w={9.6} x={4.4} y={1.4} />
      <Plot d={11.4} w={10.0} x={29.8} y={17.8} />
      {/* Piso de la oficina */}
      <Box b={{ x: 8.6, y: 20.6, z: 0.14, w: 5.6, d: 5.6, h: 0.05 }} edge={false} t={{ top: '#fbfcff', left: '#dfe7f5', right: '#c3d1ea' }} />
      <Hub f={f} glow={hubGlow(f)} />
      <Network f={f} />
      {sortItems(items)}
    </g>
  );
}

/** Brillo del nodo según el momento del video. */
function hubGlow(f: number) {
  if (f < T.s2[0] + 100) return 0;
  return cl((f - (T.s2[0] + 100)) / 40);
}

/** Pantalla del monitor del comprador: el catálogo de ATAR en miniatura. */
function MonitorScreen({ f, m }: { f: number; m: { x: number; y: number; z: number; w: number; d: number; h: number } }) {
  const on = pr(f, 135, 150);
  const yy = m.y + m.d + 0.012;
  const q = (u: number, v: number, du: number, dv: number): Pt[] => [P(m.x + u, yy, m.z + v), P(m.x + u + du, yy, m.z + v), P(m.x + u + du, yy, m.z + v + dv), P(m.x + u, yy, m.z + v + dv)];
  return (
    <g opacity={0.35 + on * 0.65}>
      <Poly fill="#f4f8ff" p={q(0.06, 0.06, m.w - 0.12, m.h - 0.12)} />
      <Poly fill={AZUL} p={q(0.06, m.h - 0.2, m.w - 0.12, 0.14)} />
      {[0, 1, 2].map((i) => (
        <Poly key={i} fill={i === 0 && f > 222 ? AZUL : '#cfdcf6'} p={q(0.14 + i * 0.44, 0.16, 0.36, 0.4)} />
      ))}
    </g>
  );
}

/* ===================================================================== */
/* Red de conexiones por escena                                           */
/* ===================================================================== */

function Network({ f }: { f: number }) {
  const out: ReactNode[] = [];
  const sites = ['comprador', 'fabricante', 'bigbags', 'insumos', 'distribuidor', 'deposito'];

  // Escena 1: tramos cortados que no llegan a ningún lado.
  const broken = cl(1 - pr(f, 225, 250)) * pr(f, 8, 30);
  if (broken > 0) sites.forEach((s) => out.push(<BrokenLink key={`b${s}`} o={broken} path={routeTo(s)} />));

  // Escena 2: al elegir el producto se ilumina la conexión del comprador hacia los proveedores.
  const c2 = pr(f, 228, 262);
  out.push(<Link key="l-comp" p={c2} path={routeTo('comprador')} pulse={(f % 50) / 50} />);
  ['fabricante', 'bigbags', 'insumos'].forEach((s, i) =>
    out.push(<Link key={`l2${s}`} p={pr(f, 250 + i * 6, 285 + i * 6)} path={polyline([...routeTo(s).list].reverse())} />),
  );

  // Escena 3: el fabricante se conecta con otras empresas.
  ['distribuidor', 'deposito'].forEach((s, i) =>
    out.push(<Link key={`l3${s}`} p={pr(f, 360 + i * 8, 395 + i * 8)} path={polyline([...routeTo(s).list].reverse())} />),
  );

  // Escena 5: toda la red, con pulsos que la recorren.
  const extra = ['norte', 'este'];
  extra.forEach((s, i) => out.push(<Link key={`l5${s}`} p={pr(f, 615 + i * 10, 660 + i * 10)} path={polyline([...routeTo(s).list].reverse())} />));
  if (f >= 600) {
    [...sites, ...extra].forEach((s, i) => {
      const route = routeTo(s);
      out.push(<Link key={`p5${s}`} o={pr(f, 610, 630)} p={1} path={route} pulse={((f + i * 17) % 70) / 70} />);
    });
  }
  return <g>{out}</g>;
}

export { BLUE, DARKBLUE, WHITE, shade };
