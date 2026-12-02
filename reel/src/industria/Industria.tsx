import type { ReactNode } from 'react';
import { AbsoluteFill, Audio, Img, staticFile, useCurrentFrame } from 'remotion';
import { fontFamily } from '../ui';
import { P, type Pt, boxFaces, onTop, polyline, pts } from './iso';
import { AZUL, BigBag, Bobbin, FabricRoll, NAVY, PelletBag, SackStack, Silo, Truck } from './objetos';
import { HUB, SITE_ANCHOR, T, World, routeTo } from './mundo';

export const IW = 1080;
export const IH = 1920;
export const IFPS = 30;
export const ITOTAL = 900;

/* ===================================================================== */
/* utilidades                                                             */
/* ===================================================================== */

const cl = (v: number) => Math.max(0, Math.min(1, v));
const pr = (f: number, a: number, b: number) => cl((f - a) / (b - a));
const eio = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eo = (t: number) => 1 - Math.pow(1 - t, 3);
const back = (t: number) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.70158;
  return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ===================================================================== */
/* cámara                                                                 */
/* ===================================================================== */

/** [fotograma, centro x, centro y (px del mundo), escala] */
const KEYS: [number, number, number, number][] = [
  [0, 150, 880, 0.46],
  [112, 140, 860, 0.6],
  [152, -470, 800, 1.32],
  [262, -485, 780, 1.44],
  [302, 640, 765, 1.18],
  [412, 690, 760, 1.3],
  [454, 165, 860, 0.68],
  [606, 155, 850, 0.72],
  [708, 165, 830, 0.5],
  [775, 150, 820, 0.47],
  [850, 120, 796, 0.36],
  [900, 120, 796, 0.35],
];

function camera(f: number) {
  let i = 0;
  while (i < KEYS.length - 2 && f > KEYS[i + 1][0]) i += 1;
  const [f0, x0, y0, s0] = KEYS[i];
  const [f1, x1, y1, s1] = KEYS[i + 1];
  const t = eio(cl((f - f0) / (f1 - f0)));
  return {
    cx: lerp(x0, x1, t),
    cy: lerp(y0, y1, t),
    s: Math.exp(lerp(Math.log(s0), Math.log(s1), t)),
    // En el cierre el nodo sube hacia donde aparece el logo.
    sy: lerp(1150, 860, eio(pr(f, 790, 850))),
  };
}

/** Grupo anclado a un punto del mundo que no se agranda con la cámara. */
const Anchor = ({ at, s, k = 1, children }: { at: Pt; s: number; k?: number; children: ReactNode }) => (
  <g transform={`translate(${at[0]} ${at[1]}) scale(${k / s})`}>{children}</g>
);

/* ===================================================================== */
/* piezas de interfaz (SVG)                                               */
/* ===================================================================== */

const txt = (size: number, weight = 600, fill = NAVY) => ({ fontFamily, fontSize: size, fontWeight: weight, fill });

function CardShadow({ x, y, w, h, r = 22 }: { x: number; y: number; w: number; h: number; r?: number }) {
  return (
    <g>
      <rect fill="#0b1738" height={h} opacity={0.08} rx={r} width={w} x={x} y={y + 18} />
      <rect fill="#0b1738" height={h} opacity={0.06} rx={r} width={w + 8} x={x - 4} y={y + 8} />
    </g>
  );
}

/** Ícono isométrico de producto, centrado en el origen. */
function ProductIcon({ kind, k = 1 }: { kind: 'bigbag' | 'sacos' | 'rollo' | 'bobina' | 'insumos' | 'silo' | 'camion'; k?: number }) {
  const node =
    kind === 'bigbag' ? <BigBag x={-0.6} y={-0.6} /> :
    kind === 'sacos' ? <SackStack rows={4} x={-0.75} y={-0.55} /> :
    kind === 'rollo' ? <FabricRoll x={-0.95} y={0} /> :
    kind === 'bobina' ? (
      <g>
        <Bobbin x={-0.4} y={-0.2} />
        <Bobbin x={0.4} y={0.1} />
        <Bobbin x={-0.1} y={0.5} />
      </g>
    ) :
    kind === 'insumos' ? (
      <g>
        <PelletBag x={-0.45} y={-0.3} />
        <PelletBag x={-0.4} y={-0.3} z={0.32} />
        <PelletBag x={-0.45} y={-0.3} z={0.64} />
      </g>
    ) :
    kind === 'silo' ? <Silo r={0.7} h={2.4} x={0} y={0} /> :
    <Truck s={0.6} x={-1.3} y={-0.35} />;
  return <g transform={`scale(${k})`}>{node}</g>;
}

function Check({ x, y, r = 12 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} fill={AZUL} r={r} />
      <path d={`M${x - r * 0.45} ${y} l${r * 0.32} ${r * 0.32} l${r * 0.6} ${-r * 0.62}`} fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth={r * 0.22} />
    </g>
  );
}

/* ---------------- escena 2: catálogo que sale del monitor ---------------- */

function Catalog({ f }: { f: number }) {
  const inT = back(pr(f, 150, 168));
  const out = eo(pr(f, 262, 276));
  const k = inT * (1 - out);
  if (k <= 0.001) return null;
  const typed = 'Big Bags';
  const nChars = Math.round(pr(f, 160, 176) * typed.length);
  const tiles: { kind: 'bigbag' | 'sacos' | 'rollo'; label: string; at: number }[] = [
    { kind: 'bigbag', label: 'Big Bags', at: 172 },
    { kind: 'sacos', label: 'Sacos PP', at: 180 },
    { kind: 'rollo', label: 'Rollos de rafia', at: 188 },
  ];
  const selected = f >= 221;
  // Cursor: entra desde abajo a la derecha y hace clic en el primer producto.
  const cm = eio(pr(f, 200, 218));
  const cx = lerp(470, 120, cm);
  const cy = lerp(500, 260, cm);
  const click = pr(f, 219, 232);
  const W = 560;
  return (
    <g opacity={Math.min(1, k * 1.4)} transform={`scale(${k})`}>
      {/* Haz que une el monitor con el catálogo */}
      <path d="M0 0 L-150 -170 L150 -170 Z" fill="url(#beam)" opacity={0.5} />
      <g transform={`translate(${-W / 2} -640)`}>
        <CardShadow h={470} w={W} x={0} y={0} />
        <rect fill="#ffffff" height={470} rx={26} stroke="#dbe5f7" strokeWidth={2} width={W} x={0} y={0} />
        <image height={40} href={staticFile('industria/logoatar.png')} width={44} x={28} y={24} />
        <text {...txt(30, 800)} x={82} y={56}>ATAR</text>
        <text {...txt(22, 600, '#64748b')} textAnchor="end" x={W - 28} y={54}>Catálogo</text>
        <rect fill="#f2f6fd" height={56} rx={16} stroke="#d4e0f6" strokeWidth={2} width={W - 56} x={28} y={88} />
        <circle cx={58} cy={116} fill="none" r={9} stroke="#64748b" strokeWidth={3} />
        <path d="M65 123 l7 7" stroke="#64748b" strokeLinecap="round" strokeWidth={3} />
        <text {...txt(24, 600, nChars ? NAVY : '#94a3b8')} x={84} y={125}>{nChars ? typed.slice(0, nChars) : 'Buscá productos…'}</text>
        {nChars > 0 && nChars < typed.length ? <rect fill={AZUL} height={26} width={2.5} x={84 + nChars * 13.5} y={104} /> : null}
        <rect fill={AZUL} height={40} rx={12} width={92} x={W - 128} y={96} />
        <text {...txt(19, 700, '#fff')} textAnchor="middle" x={W - 82} y={122}>Buscar</text>
        {tiles.map((tile, i) => {
          const tk = back(pr(f, tile.at, tile.at + 14));
          if (tk <= 0) return null;
          const tx = 28 + i * 172;
          const isSel = selected && i === 0;
          return (
            <g key={tile.kind} opacity={Math.min(1, tk * 1.5)} transform={`translate(${tx + 80} ${250}) scale(${tk}) translate(${-(tx + 80)} -250)`}>
              <rect fill={isSel ? '#eef3ff' : '#f7f9fe'} height={212} rx={18} stroke={isSel ? AZUL : '#e1e8f5'} strokeWidth={isSel ? 4 : 2} width={160} x={tx} y={164} />
              <g transform={`translate(${tx + 80} ${292})`}>
                <ProductIcon k={tile.kind === 'rollo' ? 0.95 : 1.05} kind={tile.kind} />
              </g>
              <text {...txt(20, 700)} textAnchor="middle" x={tx + 80} y={346}>{tile.label}</text>
              {isSel ? <Check r={14} x={tx + 138} y={188} /> : null}
            </g>
          );
        })}
        {/* Botón que aparece al elegir */}
        <g opacity={pr(f, 224, 236)}>
          <rect fill={AZUL} height={54} rx={16} width={W - 56} x={28} y={392} />
          <text {...txt(22, 700, '#fff')} textAnchor="middle" x={W / 2} y={427}>Ver proveedores de Big Bags  →</text>
        </g>
        {/* Cursor */}
        <g opacity={pr(f, 196, 204) * (1 - pr(f, 240, 250))} transform={`translate(${cx} ${cy})`}>
          {click > 0 && click < 1 ? <circle cx={0} cy={0} fill="none" opacity={1 - click} r={10 + click * 40} stroke={AZUL} strokeWidth={4} /> : null}
          <path d="M0 0 L0 34 L9 26 L16 41 L22 38 L15 24 L27 24 Z" fill="#ffffff" stroke={NAVY} strokeLinejoin="round" strokeWidth={3} />
        </g>
      </g>
    </g>
  );
}

/* ---------------- escena 3: productos publicados ---------------- */

function Published({ f }: { f: number }) {
  const cards: { kind: 'rollo' | 'sacos' | 'bobina'; title: string; sub: string; at: number }[] = [
    { kind: 'rollo', title: 'Tela de rafia', sub: 'Rollos · 80 a 200 g/m²', at: 318 },
    { kind: 'sacos', title: 'Sacos PP laminados', sub: '25 y 50 kg · impresos', at: 334 },
    { kind: 'bobina', title: 'Bobinas de hilo', sub: 'Hilo de polipropileno', at: 350 },
  ];
  const out = eo(pr(f, 404, 418));
  if (f < 312 || out >= 1) return null;
  return (
    <g opacity={1 - out}>
      {cards.map((c, i) => {
        const k = back(pr(f, c.at, c.at + 16));
        if (k <= 0) return null;
        const y = -560 + i * 112;
        return (
          <g key={c.title} opacity={Math.min(1, k * 1.6)} transform={`translate(0 ${(1 - k) * 260}) scale(${0.6 + 0.4 * k})`}>
            <CardShadow h={96} r={20} w={470} x={-235} y={y} />
            <rect fill="#ffffff" height={96} rx={20} stroke="#dbe5f7" strokeWidth={2} width={470} x={-235} y={y} />
            <rect fill="#eef3ff" height={72} rx={14} width={72} x={-223} y={y + 12} />
            <g transform={`translate(-187 ${y + 66})`}>
              <ProductIcon k={0.62} kind={c.kind} />
            </g>
            <text {...txt(23, 800)} x={-136} y={y + 42}>{c.title}</text>
            <text {...txt(17, 500, '#64748b')} x={-136} y={y + 70}>{c.sub}</text>
            <g opacity={pr(f, c.at + 10, c.at + 20)}>
              <rect fill="#e7f0ff" height={30} rx={15} width={118} x={102} y={y + 33} />
              <Check r={9} x={120} y={y + 48} />
              <text {...txt(15, 700, AZUL)} x={134} y={y + 54}>Publicado</text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/* ---------------- escena 4: solicitud y propuestas ---------------- */

/** Tarjeta isométrica flotante (documento). */
function IsoCard({ kind }: { kind: 'solicitud' | 'propuesta' }) {
  const b = { x: -0.8, y: -1.0, z: 0, w: 1.6, d: 2.0, h: 0.1 };
  const f = boxFaces(b);
  const blue = kind === 'propuesta';
  return (
    <g>
      <polygon fill="#0b1738" opacity={0.12} points={pts(f.top.map(([x, y]) => [x + 10, y + 70] as Pt))} />
      <polygon fill={blue ? '#0f45d6' : '#dfe7f5'} points={pts(f.left)} />
      <polygon fill={blue ? '#0a33a3' : '#c3d1ea'} points={pts(f.right)} />
      <polygon fill={blue ? AZUL : '#ffffff'} points={pts(f.top)} stroke={blue ? '#0a33a3' : '#c3d1ea'} strokeWidth={1.5} />
      <polygon fill={blue ? '#ffffff' : AZUL} opacity={blue ? 0.9 : 1} points={pts(onTop(b, 0.15, 0.15, 1.3, 0.35))} />
      {[0.7, 0.95, 1.2, 1.45].map((v, i) => (
        <polygon key={v} fill={blue ? '#ffffff' : '#cbd8f0'} opacity={blue ? 0.55 : 1} points={pts(onTop(b, 0.15, v, i === 3 ? 0.7 : 1.3, 0.1))} />
      ))}
    </g>
  );
}

const SUPPLIERS = ['fabricante', 'bigbags', 'insumos'] as const;
const PROPOSALS = [
  { site: 'fabricante', name: 'Rafitex', plazo: 'Entrega en 12 días', bar: 0.82 },
  { site: 'bigbags', name: 'Jumbopack', plazo: 'Entrega en 9 días', bar: 0.66 },
  { site: 'insumos', name: 'Polimex Andina', plazo: 'Entrega en 15 días', bar: 0.74 },
];

function lift(at: Pt, z: number): Pt {
  return [at[0], at[1] - z];
}

function Requests({ f, s }: { f: number; s: number }) {
  if (f < 440 || f > 640) return null;
  const out: ReactNode[] = [];
  const bob = Math.sin(f / 6) * 6;
  const fade = 1 - pr(f, 612, 624);
  const toHub = routeTo('comprador');
  // 1) La solicitud sube del comprador y viaja hasta el nodo.
  const t1 = eio(pr(f, 444, 474));
  if (f >= 444 && f < 476) {
    const at = toHub.at(t1);
    out.push(
      <Anchor key="doc" at={lift(at, 70 * (1 / s) * 0.9 + bob)} k={0.9} s={s}>
        <IsoCard kind="solicitud" />
      </Anchor>,
    );
  }
  // 2) Se duplica hacia tres proveedores.
  const t2 = eio(pr(f, 474, 504));
  SUPPLIERS.forEach((site, i) => {
    const path = polyline([...routeTo(site).list].reverse());
    if (f >= 474 && f < 506) {
      out.push(
        <Anchor key={`d${site}`} at={lift(path.at(t2), 70 * (1 / s) * 0.9 + bob)} k={0.9} s={s}>
          <IsoCard kind="solicitud" />
        </Anchor>,
      );
    }
    // 3) Cada proveedor recibe la consulta.
    const a = SITE_ANCHOR[site];
    const sp = P(a[0], a[1], a[2]);
    const ping = pr(f, 504 + i * 3, 528 + i * 3);
    if (ping > 0 && ping < 1) {
      out.push(
        <Anchor key={`ping${site}`} at={sp} s={s}>
          <circle cx={0} cy={0} fill="none" opacity={1 - ping} r={20 + ping * 90} stroke={AZUL} strokeWidth={5} />
        </Anchor>,
      );
    }
    const chip = back(pr(f, 506 + i * 3, 520 + i * 3)) * (1 - pr(f, 534, 544));
    if (chip > 0) {
      out.push(
        <Anchor key={`chip${site}`} at={sp} s={s}>
          <g opacity={Math.min(1, chip * 1.5)} transform={`translate(${site === 'fabricante' ? -120 : 0} -40) scale(${chip})`}>
            <rect fill="#ffffff" height={54} rx={27} stroke="#dbe5f7" strokeWidth={2} width={250} x={-125} y={-54} />
            <circle cx={-96} cy={-27} fill={AZUL} r={9} />
            <text {...txt(21, 700)} x={-78} y={-19}>Nueva solicitud</text>
          </g>
        </Anchor>,
      );
    }
    // 4) Cada uno arma su propuesta y la envía de vuelta al comprador.
    const gen = back(pr(f, 522 + i * 4, 536 + i * 4));
    const t4 = eio(pr(f, 538 + i * 4, 566 + i * 4));
    if (gen > 0 && f < 568 + i * 4) {
      const back4 = polyline([...routeTo(site).list, ...[...toHub.list].reverse().slice(1)]);
      const at = t4 > 0 ? back4.at(t4) : P(a[0], a[1], 0);
      const z = t4 > 0 ? 70 * (1 / s) * 0.9 + bob : a[2] * 46 + 20;
      out.push(
        <Anchor key={`p${site}`} at={lift(at, z)} k={0.9 * (t4 > 0 ? 1 : gen)} s={s}>
          <IsoCard kind="propuesta" />
        </Anchor>,
      );
    }
  });
  return <g opacity={fade}>{out}</g>;
}

/** Panel de comparación al pie de la pantalla (no es una compra: es para comparar). */
function Compare({ f }: { f: number }) {
  const k = eo(pr(f, 558, 576));
  const out = eo(pr(f, 616, 630));
  if (k <= 0 || out >= 1) return null;
  const y0 = 1395 + (1 - k) * 520 + out * 520;
  return (
    <g transform={`translate(80 ${y0})`}>
      <CardShadow h={420} r={30} w={920} x={0} y={0} />
      <rect fill="#ffffff" height={420} rx={30} stroke="#dbe5f7" strokeWidth={2} width={920} x={0} y={0} />
      <text {...txt(30, 800)} x={40} y={62}>Propuestas recibidas</text>
      <text {...txt(22, 600, '#64748b')} x={40} y={96}>Big Bags · 3 proveedores verificados</text>
      <rect fill="#eef3ff" height={40} rx={20} width={150} x={730} y={40} />
      <text {...txt(19, 700, AZUL)} textAnchor="middle" x={805} y={67}>Comparar</text>
      {PROPOSALS.map((p, i) => {
        const rk = eo(pr(f, 564 + i * 5, 578 + i * 5));
        const y = 128 + i * 92;
        return (
          <g key={p.name} opacity={rk} transform={`translate(${(1 - rk) * 40} 0)`}>
            <rect fill="#f7f9fe" height={78} rx={18} width={840} x={40} y={y} />
            <rect fill={AZUL} height={50} rx={12} width={50} x={56} y={y + 14} />
            <text {...txt(20, 800, '#fff')} textAnchor="middle" x={81} y={y + 46}>{p.name.slice(0, 2).toUpperCase()}</text>
            <text {...txt(23, 800)} x={124} y={y + 36}>{p.name}</text>
            <text {...txt(18, 500, '#64748b')} x={124} y={y + 62}>{p.plazo}</text>
            <rect fill="#dbe5f7" height={12} rx={6} width={260} x={470} y={y + 33} />
            <rect fill={AZUL} height={12} rx={6} width={260 * p.bar * rk} x={470} y={y + 33} />
            <text {...txt(18, 700, '#64748b')} textAnchor="end" x={862} y={y + 45}>Ver detalle</text>
          </g>
        );
      })}
    </g>
  );
}

/* ---------------- escena 5: etiquetas de la red ---------------- */

const LABELS: { site: string; text: string; at: number; dx?: number; dy?: number; pt?: [number, number, number] }[] = [
  { site: 'comprador', text: 'Compradores', at: 652, dx: 40 },
  { site: 'fabricante', text: 'Fabricantes', at: 660 },
  { site: 'insumos', text: 'Insumos', at: 668, dx: -40 },
  { site: 'bigbags', text: 'Productos', at: 676, dx: -110, dy: -10 },
  { site: 'distribuidor', text: 'Distribuidores', at: 684, dx: 120, dy: 70 },
  { site: 'deposito', text: 'Depósitos', at: 692, pt: [43, 36.3, 2.9] },
  { site: 'ruta', text: 'Logística', at: 700, dx: 60, pt: [-2, 15.8, 1.6] },
];

function NetworkLabels({ f, s }: { f: number; s: number }) {
  const out = eo(pr(f, 776, 792));
  if (f < 630 || out >= 1) return null;
  return (
    <g opacity={1 - out}>
      {LABELS.map((l) => {
        const k = back(pr(f, l.at, l.at + 16));
        if (k <= 0) return null;
        const a = l.pt ?? SITE_ANCHOR[l.site];
        const w = l.text.length * 15.5 + 66;
        const dx = l.dx ?? 0;
        const dy = l.dy ?? 0;
        return (
          <Anchor key={l.text} at={P(a[0], a[1], a[2] + 1.5)} s={s}>
            <g opacity={Math.min(1, k * 1.5)} transform={`scale(${k})`}>
              <path d={`M0 0 L${dx} ${dy - 30}`} stroke={AZUL} strokeWidth={3} />
              <g transform={`translate(${dx} ${dy})`}>
              <circle cx={0} cy={0} fill={AZUL} r={7} stroke="#fff" strokeWidth={3} />
              <rect fill={NAVY} height={52} rx={26} width={w} x={-w / 2} y={-82} />
              <circle cx={-w / 2 + 27} cy={-56} fill="#4f86ff" r={7} />
              <text {...txt(23, 700, '#fff')} x={-w / 2 + 43} y={-48}>{l.text}</text>
              </g>
              <circle cx={0} cy={0} fill={AZUL} r={7} stroke="#fff" strokeWidth={3} />
            </g>
          </Anchor>
        );
      })}
    </g>
  );
}

/* ===================================================================== */
/* textos                                                                 */
/* ===================================================================== */

const CAPTIONS: { text: string[]; from: number; to: number }[] = [
  { text: ['Una industria.', 'Miles de oportunidades.'], from: 10, to: 114 },
  { text: ['Encontrá lo que necesitás', 'para producir.'], from: 140, to: 266 },
  { text: ['Conectá tu empresa', 'con nuevos clientes.'], from: 290, to: 414 },
  { text: ['Solicitá cotizaciones', 'y compará propuestas.'], from: 440, to: 612 },
  { text: ['Toda la cadena del polipropileno', 'en un solo lugar.'], from: 630, to: 776 },
];

function Captions({ f }: { f: number }) {
  return (
    <>
      {CAPTIONS.map((c) => {
        if (f < c.from - 2 || f > c.to + 14) return null;
        const exit = eo(pr(f, c.to, c.to + 12));
        return (
          <div key={c.from} style={{ position: 'absolute', top: 200, left: 60, right: 60, textAlign: 'center', opacity: 1 - exit, transform: `translateY(${-exit * 30}px)` }}>
            {c.text.map((line, i) => {
              const k = eo(pr(f, c.from + i * 6, c.from + i * 6 + 16));
              return (
                <div key={line} style={{ overflow: 'hidden', paddingBottom: 6 }}>
                  <div
                    style={{
                      fontFamily,
                      fontWeight: 800,
                      fontSize: c.text[0].length > 26 ? 60 : 68,
                      lineHeight: 1.08,
                      letterSpacing: '-0.03em',
                      color: i === c.text.length - 1 ? AZUL : NAVY,
                      transform: `translateY(${(1 - k) * 110}%)`,
                    }}
                  >
                    {line}
                  </div>
                </div>
              );
            })}
            <div style={{ margin: '22px auto 0', height: 6, width: 90 * eo(pr(f, c.from + 14, c.from + 30)), borderRadius: 3, background: AZUL }} />
          </div>
        );
      })}
    </>
  );
}

/* ===================================================================== */
/* cierre de marca                                                        */
/* ===================================================================== */

const RING: Parameters<typeof ProductIcon>[0]['kind'][] = ['bigbag', 'rollo', 'sacos', 'bobina', 'silo', 'insumos', 'camion'];

function EndCard({ f: raw }: { f: number }) {
  const f = Math.min(raw, 866); // el último segundo queda fijo
  const dark = eio(pr(f, 784, 826));
  if (dark <= 0) return null;
  const logo = back(pr(f, 806, 830));
  const word = eo(pr(f, 822, 842));
  const tag = eo(pr(f, 834, 856));
  const ringIn = pr(f, 808, 846);
  const rot = (f - 808) * 0.12;
  const cx = 540;
  const cy = 860;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: NAVY, opacity: dark * 0.94 }} />
      <AbsoluteFill style={{ opacity: dark, background: 'radial-gradient(60% 34% at 50% 45%, rgba(21,87,245,0.45) 0%, rgba(21,87,245,0.12) 45%, transparent 75%)' }} />
      <svg height={IH} style={{ position: 'absolute', inset: 0 }} viewBox={`0 0 ${IW} ${IH}`} width={IW}>
        {[300, 380].map((r, i) => (
          <circle key={r} cx={cx} cy={cy} fill="none" opacity={0.35 * eo(ringIn) * (i ? 0.5 : 1)} r={r * (0.6 + 0.4 * eo(ringIn))} stroke="#4f86ff" strokeDasharray={i ? '4 14' : undefined} strokeWidth={2} />
        ))}
        {RING.map((kind, i) => {
          const k = back(pr(f, 810 + i * 4, 830 + i * 4));
          if (k <= 0) return null;
          const ang = (-90 + (i * 360) / RING.length + rot) * (Math.PI / 180);
          const r = 300 * (0.55 + 0.45 * eo(pr(f, 810 + i * 4, 836 + i * 4)));
          const x = cx + Math.cos(ang) * r;
          const y = cy + Math.sin(ang) * r;
          return (
            <g key={kind} opacity={Math.min(1, k * 1.5)} transform={`translate(${x} ${y}) scale(${k})`}>
              <circle cx={0} cy={0} fill="rgba(255,255,255,0.07)" r={72} stroke="rgba(125,162,255,0.45)" strokeWidth={2} />
              <g transform="translate(0 28)">
                <ProductIcon k={kind === 'camion' ? 0.8 : kind === 'silo' ? 0.9 : 1.05} kind={kind} />
              </g>
            </g>
          );
        })}
      </svg>
      <div style={{ position: 'absolute', left: cx - 120, top: cy - 112, width: 240, height: 222, transform: `scale(${logo})`, opacity: Math.min(1, logo * 1.5) }}>
        <Img src={staticFile('industria/logoatarblanco.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      </div>
      <div style={{ position: 'absolute', top: 1235, left: 0, right: 0, textAlign: 'center' }}>
        <div style={{ fontFamily, fontWeight: 900, fontSize: 150, letterSpacing: '0.06em', color: '#fff', opacity: word, transform: `translateY(${(1 - word) * 40}px)` }}>ATAR</div>
        <div style={{ fontFamily, fontWeight: 600, fontSize: 44, lineHeight: 1.25, color: 'rgba(255,255,255,0.82)', marginTop: 18, opacity: tag, transform: `translateY(${(1 - tag) * 30}px)` }}>
          El punto de encuentro de la
          <br />
          <span style={{ color: '#7da2ff' }}>industria de la rafia.</span>
        </div>
      </div>
    </AbsoluteFill>
  );
}

/* ===================================================================== */
/* composición                                                            */
/* ===================================================================== */

export function Industria() {
  // El último segundo queda completamente fijo (logo y fondo).
  const f = Math.min(useCurrentFrame(), 866);
  const cam = camera(f);
  const brand = 1 - pr(f, 780, 795);
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg,#f1f6ff 0%,#dfe9fc 55%,#d3e1fa 100%)' }}>
      <svg height={IH} style={{ position: 'absolute', inset: 0 }} viewBox={`0 0 ${IW} ${IH}`} width={IW}>
        <defs>
          <linearGradient id="beam" x1="0" x2="0" y1="1" y2="0">
            <stop offset="0" stopColor="#4f86ff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#4f86ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g transform={`translate(540 ${cam.sy}) scale(${cam.s}) translate(${-cam.cx} ${-cam.cy})`}>
          <World f={f} s={cam.s} />
          <Requests f={f} s={cam.s} />
          <NetworkLabels f={f} s={cam.s} />
          <Anchor at={P(11.45, 21.5, 1.3)} s={cam.s}>
            <Catalog f={f} />
          </Anchor>
          <Anchor at={P(24.1, 11.5, 2.4)} s={cam.s}>
            <g transform="translate(150 0)">
            <Published f={f} />
            </g>
          </Anchor>
        </g>
        <Compare f={f} />
      </svg>
      {/* Degradé superior para que los textos se lean sobre el mundo */}
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(241,246,255,0.97) 0%, rgba(241,246,255,0.9) 22%, rgba(241,246,255,0) 34%)', opacity: brand }} />
      <div style={{ position: 'absolute', top: 92, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 14, opacity: brand * pr(f, 0, 14) }}>
        <Img src={staticFile('industria/logoatar.png')} style={{ width: 52, height: 48, objectFit: 'contain' }} />
        <span style={{ fontFamily, fontWeight: 800, fontSize: 38, color: NAVY, letterSpacing: '-0.01em' }}>ATAR</span>
      </div>
      <Captions f={f} />
      <EndCard f={f} />
      {/* Música + efectos ya mezclados (las pistas sueltas quedan en public/industria). */}
      <Audio src={staticFile('industria/mezcla.wav')} />
    </AbsoluteFill>
  );
}

export { HUB };
