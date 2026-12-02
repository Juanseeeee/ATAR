/**
 * Proyección isométrica del mundo de "Toda la industria conectada".
 *
 * El mundo se mide en unidades (1 unidad ≈ 1 metro de planta). x crece hacia
 * abajo a la derecha, y hacia abajo a la izquierda y z hacia arriba. El
 * observador mira desde +x +y +z: las caras visibles de una caja son la de
 * arriba, la del frente izquierdo (y máx.) y la del frente derecho (x máx.).
 */

export const U = 46;
const C = Math.cos(Math.PI / 6);
const S = 0.5;

export type Pt = [number, number];

export function P(x: number, y: number, z = 0): Pt {
  return [(x - y) * C * U, ((x + y) * S - z) * U];
}

export const pts = (list: Pt[]) => list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');

/* ------------------------------------------------------------------ color */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** k > 0 aclara hacia blanco, k < 0 oscurece hacia negro (−1..1). */
export function shade(hex: string, k: number) {
  const [r, g, b] = hexToRgb(hex);
  const t = k >= 0 ? 255 : 0;
  const a = Math.abs(k);
  const m = (c: number) => Math.round(c + (t - c) * a);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

export function mix(a: string, b: string, t: number) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const m = (p: number, q: number) => Math.round(p + (q - p) * t);
  return `rgb(${m(r1, r2)},${m(g1, g2)},${m(b1, b2)})`;
}

/* ------------------------------------------------------------- geometría */

export type BoxSpec = { x: number; y: number; z?: number; w: number; d: number; h: number };

export function boxFaces({ x, y, z = 0, w, d, h }: BoxSpec) {
  return {
    top: [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)] as Pt[],
    // Frente izquierdo: plano y = y + d.
    left: [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)] as Pt[],
    // Frente derecho: plano x = x + w.
    right: [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)] as Pt[],
  };
}

/** Rectángulo sobre el frente izquierdo de una caja (u a lo largo de x, v en altura). */
export function onLeft(b: BoxSpec, u: number, v: number, du: number, dv: number): Pt[] {
  const z = b.z ?? 0;
  const yy = b.y + b.d + 0.01;
  return [P(b.x + u, yy, z + v), P(b.x + u + du, yy, z + v), P(b.x + u + du, yy, z + v + dv), P(b.x + u, yy, z + v + dv)];
}

/** Rectángulo sobre el frente derecho (u a lo largo de y, v en altura). */
export function onRight(b: BoxSpec, u: number, v: number, du: number, dv: number): Pt[] {
  const z = b.z ?? 0;
  const xx = b.x + b.w + 0.01;
  return [P(xx, b.y + u, z + v), P(xx, b.y + u + du, z + v), P(xx, b.y + u + du, z + v + dv), P(xx, b.y + u, z + v + dv)];
}

/** Rectángulo sobre el techo (u en x, v en y). */
export function onTop(b: BoxSpec, u: number, v: number, du: number, dv: number): Pt[] {
  const z = (b.z ?? 0) + b.h + 0.01;
  return [P(b.x + u, b.y + v, z), P(b.x + u + du, b.y + v, z), P(b.x + u + du, b.y + v + dv, z), P(b.x + u, b.y + v + dv, z)];
}

/** Círculo 3D de radio r, centrado en c, perpendicular al eje dado. */
export function circle(c: [number, number, number], axis: 'x' | 'y' | 'z', r: number, n = 28, phase = 0): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = phase + (i / n) * Math.PI * 2;
    const a = Math.cos(t) * r;
    const b = Math.sin(t) * r;
    if (axis === 'z') out.push(P(c[0] + a, c[1] + b, c[2]));
    else if (axis === 'x') out.push(P(c[0], c[1] + a, c[2] + b));
    else out.push(P(c[0] + a, c[1], c[2] + b));
  }
  return out;
}

export function hull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i -= 1) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return [...lower, ...upper];
}

/* ------------------------------------------------------------ recorridos */

/** Polilínea en coordenadas de pantalla con largo acumulado, para mover cosas por ella. */
export function polyline(list: Pt[]) {
  const acc = [0];
  for (let i = 1; i < list.length; i += 1) {
    acc.push(acc[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]));
  }
  const total = acc[acc.length - 1] || 1;
  const at = (t: number): Pt => {
    const target = Math.max(0, Math.min(1, t)) * total;
    for (let i = 1; i < list.length; i += 1) {
      if (acc[i] >= target) {
        const k = (target - acc[i - 1]) / (acc[i] - acc[i - 1] || 1);
        return [list[i - 1][0] + (list[i][0] - list[i - 1][0]) * k, list[i - 1][1] + (list[i][1] - list[i - 1][1]) * k];
      }
    }
    return list[list.length - 1];
  };
  const d = list.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join(' ');
  return { at, total, d, list };
}

/** Recorrido sobre el piso (z fijo), en unidades del mundo. */
export const groundPath = (list: [number, number][], z = 0.06) => polyline(list.map(([x, y]) => P(x, y, z)));

/* -------------------------------------------------------------- tiempos */

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
/** Progreso 0..1 entre dos fotogramas. */
export const prog = (f: number, a: number, b: number) => clamp01((f - a) / (b - a));
/** Rebote suave de entrada (sobrepasa un poco y asienta). */
export const pop = (t: number) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
