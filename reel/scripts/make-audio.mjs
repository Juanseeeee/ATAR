// Genera las dos pistas TEMPORALES del reel (sintetizadas, sin samples):
//   public/audio/musica-temporal.wav  -> cama musical (tensión -> resolución)
//   public/audio/sfx.wav              -> golpes, avisos, clicks y barridos
// Están separadas para poder reemplazar la música por una pista definitiva sin
// perder el diseño de sonido. Los tiempos siguen a src/config.ts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 44100;
const DUR = 30;
const N = SR * DUR;
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/audio');
fs.mkdirSync(out, { recursive: true });

let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const noise = () => rand() * 2 - 1;
const TAU = Math.PI * 2;

function track() {
  return { l: new Float32Array(N), r: new Float32Array(N) };
}
/** Suma un sonido: fn(t, i) -> muestra, desde `at` segundos durante `len`. */
function add(tr, at, len, fn, pan = 0, gain = 1) {
  const start = Math.floor(at * SR);
  const count = Math.floor(len * SR);
  const gl = gain * Math.min(1, 1 - pan);
  const gr = gain * Math.min(1, 1 + pan);
  for (let i = 0; i < count && start + i < N; i += 1) {
    if (start + i < 0) continue;
    const s = fn(i / SR, i);
    tr.l[start + i] += s * gl;
    tr.r[start + i] += s * gr;
  }
}
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
function lowpass(cut) {
  let y = 0;
  const k = 1 - Math.exp((-TAU * cut) / SR);
  return (x) => (y += k * (x - y));
}

/* ------------------------------ MÚSICA ------------------------------ */
const music = track();
// Drone grave de toda la pieza (La1), con batido lento.
add(music, 0, 26, (t) => {
  const swell = 0.55 + 0.45 * Math.sin(TAU * 0.11 * t);
  return (Math.sin(TAU * 55 * t) + 0.5 * Math.sin(TAU * 55.6 * t) + 0.25 * Math.sin(TAU * 110.4 * t)) * 0.16 * swell * Math.min(1, t / 1.5);
});
// Problema (4-10 s): pulso que acelera la tensión + nota disonante.
for (let beat = 0; beat < 24; beat += 1) {
  const at = 4 + beat * 0.25;
  const strong = beat % 4 === 0;
  add(music, at, 0.22, (t) => Math.sin(TAU * (strong ? 62 : 49) * t * (1 + 2 * Math.exp(-t * 30))) * env(t, 0.004, 0.07) * (strong ? 0.5 : 0.22) * (0.5 + beat / 48));
  const lp = lowpass(6000);
  add(music, at + 0.125, 0.05, (t) => lp(noise()) * env(t, 0.001, 0.012) * 0.1, beat % 2 ? 0.4 : -0.4);
}
add(music, 4, 6, (t) => (Math.sin(TAU * 116.5 * t) + Math.sin(TAU * 123.5 * t)) * 0.035 * (t / 6));
// Pregunta (13-16 s): nota que sube hacia la resolución.
add(music, 13, 3, (t) => {
  const f = 110 * Math.pow(2, (t / 3) * 1);
  return Math.sin(TAU * f * t * 0.5 + Math.sin(TAU * 0.5 * t)) * 0.1 * Math.pow(t / 3, 2);
});
// ATAR (16-30 s): acorde mayor abierto que resuelve, con latido suave.
const chord = [110, 164.81, 220, 277.18, 329.63, 440];
add(music, 16, 14, (t) => {
  let s = 0;
  chord.forEach((f, i) => {
    s += Math.sin(TAU * f * t + i) * (i < 3 ? 0.07 : 0.045) * (1 + 0.15 * Math.sin(TAU * (0.2 + i * 0.03) * t));
  });
  const pulse = 0.8 + 0.2 * Math.sin(TAU * 2 * t);
  const fade = t > 12.5 ? Math.max(0, 1 - (t - 12.5) / 1.5) : 1;
  return s * Math.min(1, t / 0.6) * pulse * fade;
});
// Arpegio limpio durante la solución (20-26 s).
[0, 2, 4, 5, 4, 2, 0, 2, 4, 5, 4, 5].forEach((idx, n) => {
  add(music, 20 + n * 0.5, 0.6, (t) => Math.sin(TAU * chord[idx] * 2 * t) * env(t, 0.005, 0.18) * 0.07, n % 2 ? 0.35 : -0.35);
});

/* -------------------------------- SFX -------------------------------- */
const sfx = track();
function impact(at, gain = 1) {
  add(sfx, at, 1.6, (t) => Math.sin(TAU * 42 * t * (1 + 1.6 * Math.exp(-t * 18))) * env(t, 0.003, 0.35) * 0.9 * gain);
  const lp = lowpass(900);
  add(sfx, at, 0.9, (t) => lp(noise()) * env(t, 0.002, 0.16) * 0.7 * gain);
}
function clank(at, pan = 0) {
  // Golpe metálico: parciales inarmónicos.
  add(sfx, at, 0.7, (t) => [311, 523, 847, 1291].reduce((s, f, i) => s + Math.sin(TAU * f * t) * Math.exp(-t * (7 + i * 5)), 0) * 0.07, pan);
}
function blip(at, f, pan = 0) {
  add(sfx, at, 0.22, (t) => (Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 1.5 * t)) * env(t, 0.004, 0.05) * 0.16, pan);
}
function key(at, pan = 0) {
  const lp = lowpass(3500 + rand() * 2500);
  add(sfx, at, 0.05, (t) => lp(noise()) * env(t, 0.001, 0.01) * 0.3, pan);
}
function whoosh(at, len = 0.6, gain = 1) {
  let y = 0;
  add(sfx, at, len, (t) => {
    const x = t / len;
    const k = 1 - Math.exp((-TAU * (300 + 5000 * x * x)) / SR);
    y += k * (noise() - y);
    return y * Math.sin(Math.PI * x) * 0.35 * gain;
  });
}
function click(at) {
  add(sfx, at, 0.06, (t) => Math.sin(TAU * 1800 * t) * env(t, 0.001, 0.008) * 0.25);
}

// 0-4 s: la industria. Golpe de apertura y un golpe metálico por cada corte.
impact(0, 1);
[1, 2, 3].forEach((s, i) => { clank(s, i % 2 ? 0.3 : -0.3); impact(s, 0.35); });
// Máquina de fondo (zumbido rítmico) durante la apertura.
add(sfx, 0, 4, (t) => Math.sin(TAU * 98 * t) * (0.5 + 0.5 * Math.sign(Math.sin(TAU * 6 * t))) * 0.035 * Math.min(1, (4 - t) / 0.5));
// 4-10 s: el problema. Avisos y tecleo cada vez más densos.
whoosh(3.75, 0.4);
for (let t = 4.1; t < 9.9; ) {
  const density = 0.34 - ((t - 4) / 6) * 0.2;
  const pan = rand() * 1.6 - 0.8;
  if (rand() > 0.45) blip(t, [880, 1046, 1318, 1568][Math.floor(rand() * 4)], pan);
  else for (let k = 0; k < 3; k += 1) key(t + k * 0.06, pan);
  t += density * (0.6 + rand() * 0.8);
}
[6, 8].forEach((s) => { whoosh(s - 0.2, 0.35, 0.8); impact(s, 0.4); });
// Timbre de llamada perdida.
[6.6, 6.85, 8.7, 8.95].forEach((s) => blip(s, 620, 0.5));
// 10-13 s: el problema resumido. Dos golpes secos, casi en silencio.
whoosh(9.6, 0.45, 1.2);
impact(10, 1.1);
impact(11.5, 1.2);
// 13-16 s: la pregunta. Barrido largo hacia el logo.
whoosh(14.2, 1.8, 1.1);
// 16 s: aparece ATAR.
impact(16, 0.9);
add(sfx, 16, 2.2, (t) => (Math.sin(TAU * 880 * t) + Math.sin(TAU * 1320 * t) * 0.6 + Math.sin(TAU * 1760 * t) * 0.3) * env(t, 0.01, 0.6) * 0.08);
// 20-26 s: buscá / encontrá / cotizá.
[20, 22, 24].forEach((s) => { whoosh(s - 0.22, 0.32, 0.7); impact(s, 0.3); click(s + 0.45); click(s + 1.1); });
// 26 s: cierre.
whoosh(25.7, 0.4);
impact(26, 0.8);
add(sfx, 28.2, 1.6, (t) => (Math.sin(TAU * 880 * t) + Math.sin(TAU * 1320 * t) * 0.5) * env(t, 0.01, 0.5) * 0.06);

/* ------------------------------- SALIDA ------------------------------- */
function write(name, tr, master) {
  const buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i += 1) {
    // Fundido final y saturación suave para que no recorte.
    const fade = i > N - SR * 0.6 ? (N - i) / (SR * 0.6) : 1;
    buf.writeInt16LE(Math.round(Math.tanh(tr.l[i] * master) * fade * 32000), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.tanh(tr.r[i] * master) * fade * 32000), 46 + i * 4);
  }
  fs.writeFileSync(path.join(out, name), buf);
  console.log('escrito', name);
}
write('musica-temporal.wav', music, 1.6);
write('sfx.wav', sfx, 1.1);
