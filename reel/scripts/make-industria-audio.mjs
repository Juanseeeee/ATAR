// Banda sonora de "Toda la industria conectada" (30 s, 120 BPM), 100 % sintetizada:
//   public/industria/musica.wav -> música electrónica corporativa
//   public/industria/sfx.wav    -> efectos: barridos de cámara, pops, clics, conexiones, impacto final
// Van separadas para poder mezclarlas aparte con la locución.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 44100;
const DUR = 30;
const N = SR * DUR;
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/industria');
fs.mkdirSync(out, { recursive: true });

const TAU = Math.PI * 2;
let seed = 11;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const noise = () => rand() * 2 - 1;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const BEAT = 0.5;
const BAR = 2;

const track = () => ({ l: new Float32Array(N), r: new Float32Array(N) });
function add(tr, at, len, fn, pan = 0, gain = 1) {
  const start = Math.floor(at * SR);
  const count = Math.floor(len * SR);
  const gl = gain * Math.min(1, 1 - pan);
  const gr = gain * Math.min(1, 1 + pan);
  for (let i = 0; i < count; i += 1) {
    const k = start + i;
    if (k < 0 || k >= N) continue;
    const s = fn(i / SR, i);
    tr.l[k] += s * gl;
    tr.r[k] += s * gr;
  }
}
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
const adsr = (t, len, a, r) => Math.min(1, t / a) * Math.min(1, Math.max(0, (len - t) / r));
function onePole(cut) {
  let y = 0;
  const k = 1 - Math.exp((-TAU * cut) / SR);
  return (x, c) => {
    const kk = c ? 1 - Math.exp((-TAU * c) / SR) : k;
    y += kk * (x - y);
    return y;
  };
}
/** Diente de sierra con poco aliasing (polyBLEP). */
function saw(freq) {
  let ph = rand();
  const dt = freq / SR;
  return () => {
    ph += dt;
    if (ph >= 1) ph -= 1;
    let v = 2 * ph - 1;
    if (ph < dt) {
      const t = ph / dt;
      v -= t + t - t * t - 1;
    } else if (ph > 1 - dt) {
      const t = (ph - 1) / dt;
      v -= t * t + t + t + 1;
    }
    return v;
  };
}

/* ------------------------------------------------------------- armonía */
// Am | F | C | G  (un acorde por compás); el cierre resuelve en Cmaj9.
const CHORDS = [
  { root: 45, tones: [57, 60, 64, 69] },
  { root: 41, tones: [53, 57, 60, 65] },
  { root: 48, tones: [55, 60, 64, 67] },
  { root: 43, tones: [55, 59, 62, 67] },
];
const chordAt = (bar) => CHORDS[((bar % 4) + 4) % 4];
// El golpe final cae cuando aparece el logo (fotograma 806).
const IMPACT = 806 / 30;

/* --------------------------------------------------------------- música */
const music = track();
const pads = track();

// Pad: sierras desafinadas con filtro que se abre con la canción.
for (let bar = 0; bar < 13; bar += 1) {
  const t0 = bar * BAR;
  const ch = chordAt(bar);
  ch.tones.forEach((m, n) => {
    [-0.09, 0.0, 0.08].forEach((det, d) => {
      const osc = saw(mtof(m + det));
      const lp = onePole(600);
      add(pads, t0, BAR + 0.25, (t) => {
        const now = t0 + t;
        const cut = 500 + Math.min(1, now / 20) * 2600;
        return lp(osc(), cut) * adsr(t, BAR + 0.25, 0.35, 0.4) * 0.05;
      }, (d - 1) * 0.5 + (n - 1.5) * 0.08);
    });
  });
}
// Acorde final largo (Cmaj9) después del impacto.
[36, 48, 60, 64, 67, 71, 74].forEach((m, n) => {
  [-0.1, 0.1].forEach((det, d) => {
    const osc = saw(mtof(m + det));
    const lp = onePole(2500);
    add(pads, IMPACT, DUR - IMPACT, (t) => lp(osc(), 3200 - t * 500) * env(t, 0.02, 1.9) * (m < 50 ? 0.09 : 0.055), d ? 0.4 : -0.4);
  });
});

// Bajo: corcheas con pulso de compresión lateral contra el bombo.
for (let bar = 2; bar < 13; bar += 1) {
  const ch = chordAt(bar);
  for (let e = 0; e < 8; e += 1) {
    const at = bar * BAR + e * (BEAT / 2);
    const f0 = mtof(ch.root - 12 + (e % 4 === 3 ? 12 : 0));
    const lp = onePole(380);
    let ph = 0;
    add(music, at, BEAT / 2, (t) => {
      ph += f0 / SR;
      const v = Math.sin(TAU * ph) * 0.8 + (2 * (ph % 1) - 1) * 0.25;
      return lp(v) * env(t, 0.004, 0.16) * 0.34;
    });
  }
}

// Arpegio en semicorcheas que se va abriendo.
for (let bar = 1; bar < 13; bar += 1) {
  const ch = chordAt(bar);
  const order = [0, 1, 2, 3, 2, 1, 3, 2];
  for (let s = 0; s < 16; s += 1) {
    if (bar < 2 && s % 2) continue;
    const at = bar * BAR + s * (BEAT / 4);
    const m = ch.tones[order[s % 8]] + 12;
    const f0 = mtof(m);
    const lp = onePole(1200);
    let ph = rand();
    const open = Math.min(1, at / 22);
    add(music, at, 0.22, (t) => {
      ph += f0 / SR;
      const sq = (ph % 1) < 0.5 ? 1 : -1;
      return lp(sq * 0.6 + Math.sin(TAU * ph) * 0.4, 900 + open * 4200) * env(t, 0.002, 0.07 + open * 0.05) * (0.07 + open * 0.05);
    }, s % 2 ? 0.35 : -0.35);
  }
}

const drums = track();
// Bombo en negras desde los 4 s.
const kicks = [];
for (let b = 8; b < 52; b += 1) kicks.push(b * BEAT);
kicks.forEach((at) => {
  add(drums, at, 0.4, (t) => {
    const fr = 46 + 110 * Math.exp(-t * 32);
    return Math.sin(TAU * fr * t) * env(t, 0.001, 0.16) * 0.9 + noise() * env(t, 0.0005, 0.004) * 0.25;
  });
});
// Hi-hats a contratiempo desde los 14 s y palmas en 2 y 4.
for (let b = 28; b < 52; b += 1) {
  const hp = { y: 0, x: 0 };
  add(drums, b * BEAT + BEAT / 2, 0.08, (t) => {
    const x = noise();
    hp.y = 0.96 * (hp.y + x - hp.x);
    hp.x = x;
    return hp.y * env(t, 0.001, 0.025) * 0.16;
  }, 0.25);
  if (b % 2 === 1 && b >= 30) {
    add(drums, b * BEAT, 0.25, (t) => {
      const burst = t < 0.03 ? (Math.floor(t / 0.01) % 2 ? 0.6 : 1) : 1;
      return noise() * env(t, 0.001, 0.09) * burst * 0.2;
    }, -0.1);
  }
}
// Redoble y subida antes del impacto.
for (let i = 0; i < 16; i += 1) {
  const at = IMPACT - 2 + i * 0.125;
  add(drums, at, 0.1, (t) => noise() * env(t, 0.001, 0.03) * (0.06 + i * 0.012));
}
{
  const lp = onePole(300);
  add(music, 22.5, IMPACT - 22.5, (t) => {
    const k = t / (IMPACT - 22.5);
    return lp(noise(), 300 + k * k * 9000) * k * k * 0.28;
  });
  let ph = 0;
  add(music, 23, IMPACT - 23, (t) => {
    const k = t / (IMPACT - 23);
    ph += (200 + k * k * 700) / SR;
    return Math.sin(TAU * ph) * k * k * 0.05;
  });
}
// Impacto del logo: golpe grave + platillo.
add(drums, IMPACT, 3.5, (t) => Math.sin(TAU * (38 + 60 * Math.exp(-t * 18)) * t) * env(t, 0.002, 0.9) * 0.95);
{
  const hp = { y: 0, x: 0 };
  add(drums, IMPACT, 3.8, (t) => {
    const x = noise();
    hp.y = 0.9 * (hp.y + x - hp.x);
    hp.x = x;
    return hp.y * env(t, 0.003, 1.1) * 0.22;
  });
}

// Reverb simple (Schroeder) sobre pads y arpegio.
function reverb(tr, mix = 0.28) {
  const combs = [1557, 1617, 1491, 1422].map((n) => ({ buf: new Float32Array(n), i: 0, fb: 0.78 }));
  const aps = [225, 556].map((n) => ({ buf: new Float32Array(n), i: 0 }));
  for (const ch of ['l', 'r']) {
    const x = tr[ch];
    const off = ch === 'r' ? 23 : 0;
    combs.forEach((c) => { c.buf = new Float32Array(c.buf.length + off); c.i = 0; });
    aps.forEach((a) => { a.buf.fill(0); a.i = 0; });
    for (let k = 0; k < N; k += 1) {
      let y = 0;
      for (const c of combs) {
        const v = c.buf[c.i];
        c.buf[c.i] = x[k] + v * c.fb;
        c.i = (c.i + 1) % c.buf.length;
        y += v;
      }
      y /= combs.length;
      for (const a of aps) {
        const v = a.buf[a.i];
        const o = -y + v;
        a.buf[a.i] = y + v * 0.5;
        a.i = (a.i + 1) % a.buf.length;
        y = o;
      }
      x[k] = x[k] * (1 - mix) + y * mix * 1.6;
    }
  }
}
reverb(pads, 0.3);
reverb(music, 0.18);

// Compresión lateral: pads y bajo bajan con cada bombo.
const duck = new Float32Array(N).fill(1);
kicks.forEach((at) => {
  const s = Math.floor(at * SR);
  for (let i = 0; i < SR * 0.3 && s + i < N; i += 1) duck[s + i] = Math.min(duck[s + i], 1 - 0.55 * Math.exp(-i / (SR * 0.09)));
});
for (let k = 0; k < N; k += 1) {
  music.l[k] = music.l[k] * duck[k] + pads.l[k] * duck[k] + drums.l[k];
  music.r[k] = music.r[k] * duck[k] + pads.r[k] * duck[k] + drums.r[k];
}
// Entrada y salida suaves.
for (let k = 0; k < N; k += 1) {
  const t = k / SR;
  const g = Math.min(1, t / 0.6) * Math.min(1, (DUR - t) / 1.2);
  music.l[k] *= g;
  music.r[k] *= g;
}

/* ------------------------------------------------------------------ sfx */
const sfx = track();
const f2s = (f) => f / 30;

function whoosh(at, len = 0.9, gain = 0.32, up = true) {
  const lp = onePole(400);
  add(sfx, at, len, (t) => {
    const k = t / len;
    const sweep = up ? 300 + Math.sin(Math.PI * k) * 3800 : 4000 - k * 3600;
    return lp(noise(), sweep) * Math.sin(Math.PI * k) * gain;
  }, 0);
}
function pop(at, pitch = 880, gain = 0.25, pan = 0) {
  add(sfx, at, 0.18, (t) => Math.sin(TAU * (pitch * (1 + 0.6 * Math.exp(-t * 40))) * t) * env(t, 0.002, 0.05) * gain, pan);
}
function tick(at, gain = 0.12) {
  add(sfx, at, 0.03, (t) => noise() * env(t, 0.0005, 0.006) * gain);
}
function chime(at, notes, gain = 0.12, gap = 0.07) {
  notes.forEach((m, i) => {
    const fr = mtof(m);
    add(sfx, at + i * gap, 1.2, (t) => (Math.sin(TAU * fr * t) + 0.3 * Math.sin(TAU * fr * 2 * t)) * env(t, 0.003, 0.35) * gain, (i - 1) * 0.3);
  });
}
function zip(at, len = 0.6, gain = 0.1) {
  let ph = 0;
  add(sfx, at, len, (t) => {
    const k = t / len;
    ph += (500 + k * 1600) / SR;
    return Math.sin(TAU * ph) * Math.sin(Math.PI * k) * gain;
  });
}

// Movimientos de cámara.
whoosh(f2s(108), 1.3, 0.3);
whoosh(f2s(262), 1.4, 0.3);
whoosh(f2s(410), 1.4, 0.28);
whoosh(f2s(606), 1.8, 0.3, false);
whoosh(f2s(784), 1.4, 0.24);
// Escena 1: actividad de fábrica lejana.
{
  const lp = onePole(180);
  add(sfx, 0, 4.2, (t) => lp(noise()) * 0.35 * Math.min(1, t / 0.8) * Math.min(1, (4.2 - t) / 0.8));
}
// Escena 2: tipeo, catálogo, productos que salen de la pantalla, clic y conexión.
pop(f2s(150), 520, 0.18);
for (let c = 0; c < 8; c += 1) tick(f2s(160 + c * 2), 0.1);
[172, 180, 188].forEach((fr, i) => pop(f2s(fr), 760 + i * 120, 0.2, (i - 1) * 0.3));
[192, 200, 208].forEach((fr, i) => pop(f2s(fr + 4), 330 + i * 60, 0.24, (i - 1) * 0.3));
tick(f2s(220), 0.35);
pop(f2s(221), 1200, 0.12);
zip(f2s(228), 0.9, 0.09);
chime(f2s(232), [76, 79, 83], 0.07);
// Escena 3: zumbido de máquinas, productos publicados y nuevas conexiones.
{
  let ph = 0;
  add(sfx, f2s(290), 4.6, (t) => {
    ph += 58 / SR;
    return (Math.sin(TAU * ph) * 0.6 + Math.sin(TAU * ph * 2.02) * 0.3) * 0.06 * Math.min(1, t / 0.6) * Math.min(1, (4.6 - t) / 0.8);
  });
}
[318, 334, 350].forEach((fr, i) => chime(f2s(fr + 8), [72 + i * 2, 79 + i * 2], 0.08, 0.06));
zip(f2s(360), 1.0, 0.08);
// Escena 4: solicitud, duplicado, avisos, propuestas y panel.
whoosh(f2s(444), 1.0, 0.2);
[0, 1, 2].forEach((i) => pop(f2s(474 + i * 2), 640 + i * 90, 0.14, (i - 1) * 0.5));
whoosh(f2s(476), 1.0, 0.16);
[0, 1, 2].forEach((i) => chime(f2s(504 + i * 3), [81, 86], 0.07, 0.08));
[0, 1, 2].forEach((i) => pop(f2s(522 + i * 4), 900, 0.12, (i - 1) * 0.4));
whoosh(f2s(538), 1.1, 0.18);
whoosh(f2s(556), 0.8, 0.16);
chime(f2s(574), [72, 76, 79, 84], 0.06, 0.05);
// Escena 5: la red se enciende.
{
  let ph = 0;
  add(sfx, f2s(606), 3.2, (t) => {
    ph += (900 + Math.sin(t * 9) * 40) / SR;
    return Math.sin(TAU * ph) * 0.025 * Math.min(1, t / 0.4) * Math.min(1, (3.2 - t) / 1.2) + noise() * 0.006 * Math.sin((Math.PI * t) / 3.2);
  });
}
[652, 660, 668, 676, 684, 692, 700].forEach((fr, i) => pop(f2s(fr + 3), 700 + (i % 4) * 110, 0.12, ((i % 3) - 1) * 0.4));
// Escena 6: brillo del logo.
chime(f2s(808), [84, 88, 91, 96], 0.05, 0.04);

/* ------------------------------------------------------------ escritura */
function normalize(tr, peak) {
  let m = 0;
  for (let k = 0; k < N; k += 1) m = Math.max(m, Math.abs(tr.l[k]), Math.abs(tr.r[k]));
  const g = m > 0 ? peak / m : 1;
  for (let k = 0; k < N; k += 1) {
    tr.l[k] *= g;
    tr.r[k] *= g;
  }
}
function writeWav(file, tr) {
  const data = Buffer.alloc(N * 4);
  for (let k = 0; k < N; k += 1) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, tr.l[k])) * 32767), k * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, tr.r[k])) * 32767), k * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}
normalize(music, 0.7);
normalize(sfx, 0.55);
writeWav(path.join(out, 'musica.wav'), music);
writeWav(path.join(out, 'sfx.wav'), sfx);
// Mezcla completa (música + efectos) para el entregable de audio.
const full = track();
for (let k = 0; k < N; k += 1) {
  full.l[k] = music.l[k] + sfx.l[k];
  full.r[k] = music.r[k] + sfx.r[k];
}
normalize(full, 0.89);
writeWav(path.join(out, 'mezcla.wav'), full);
console.log('ok', out);
