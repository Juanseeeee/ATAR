"""
Música épica TEMPORAL del institucional (sintetizada, sin samples).
Sigue los cortes de src/inst/config.ts. Salida: public/inst/musica-epica.wav
Uso: python3 scripts/musica_epica.py   (requiere numpy)
"""
import wave
import numpy as np

SR = 44100
DUR = 62.0
N = int(SR * DUR)
rng = np.random.default_rng(3)
L = np.zeros(N); R = np.zeros(N)

# Marcas del video, en segundos.
T_PROBLEMA, T_GIRO, T_LOGO, T_SOLUCION, T_CIERRE = 10.0, 21.0, 746 / 30, 28.0, 55.0
PASOS = [28.0 + i * 5.4 for i in range(5)]
BPM = 88.0
BEAT = 60 / BPM

def hz(m): return 440.0 * 2 ** ((m - 69) / 12)

def put(at, sig, pan=0.0, gain=1.0):
    i0 = int(at * SR)
    if i0 >= N: return
    sig = sig[:N - i0] * gain
    L[i0:i0 + len(sig)] += sig * np.sqrt(0.5 * (1 - pan))
    R[i0:i0 + len(sig)] += sig * np.sqrt(0.5 * (1 + pan))

def env(n, a, r, sustain=True):
    t = np.arange(n) / SR
    e = np.minimum(t / max(a, 1e-3), 1)
    if r > 0: e *= np.minimum((n / SR - t) / r, 1)
    return np.clip(e, 0, 1)

def fft_filter(x, lo=None, hi=None):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** 4)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4)
    return np.fft.irfft(X * g, len(x))

def brass(f, dur, bright=7.0, a=0.35):
    """Bronces/cuerdas graves: saw aditivo con brillo que abre en el ataque."""
    n = int(dur * SR); t = np.arange(n) / SR
    open_ = np.minimum(t / (a * 1.6), 1)
    out = np.zeros(n)
    for k in range(1, 18):
        if f * k > 9000: break
        amp = (1 / k) * np.exp(-k / (2 + bright * open_))
        out += amp * np.sin(2 * np.pi * f * k * t * (1 + 0.0015 * np.sin(2 * np.pi * 5 * t)) + k)
    return out * env(n, a, min(0.8, dur * 0.4))

def choir(f, dur, a=0.9):
    """Coro "ah": armónicos pesados por formantes (700 y 1200 Hz)."""
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for det in (-0.004, 0.0, 0.004):
        for k in range(1, 14):
            fk = f * (1 + det) * k
            w = np.exp(-((fk - 700) / 260) ** 2) + 0.7 * np.exp(-((fk - 1200) / 320) ** 2) + 0.25 / k
            out += w * np.sin(2 * np.pi * fk * t + np.sin(2 * np.pi * 4.8 * t) * 0.002 * k + det * 100)
    return out * env(n, a, 1.2) / 3

def pluck_str(f, dur=0.32):
    """Cuerdas en staccato para el ostinato."""
    n = int(dur * SR); t = np.arange(n) / SR
    out = sum((1 / k) * np.sin(2 * np.pi * f * k * t) for k in range(1, 9))
    return out * np.minimum(t / 0.012, 1) * np.exp(-t * 7)

def taiko(gain=1.0, pitch=58):
    n = int(1.6 * SR); t = np.arange(n) / SR
    body = np.sin(2 * np.pi * (pitch * t + 40 * (1 - np.exp(-t * 18)) / 18)) * np.exp(-t * 4.5)
    skin = fft_filter(rng.standard_normal(n), hi=900) * np.exp(-t * 22) * 0.6
    return (body + skin) * gain

def boom(gain=1.0):
    n = int(4.5 * SR); t = np.arange(n) / SR
    sub = np.sin(2 * np.pi * (34 * t + 50 * (1 - np.exp(-t * 9)) / 9)) * np.exp(-t * 1.1)
    crash = fft_filter(rng.standard_normal(n), lo=2500) * np.exp(-t * 2.2) * 0.25
    return (sub + crash) * gain

def riser(dur):
    n = int(dur * SR); t = np.arange(n) / SR; k = t / dur
    noise = rng.standard_normal(n)
    lows, highs = fft_filter(noise, hi=600), fft_filter(noise, lo=1500, hi=9000)
    sweep = np.sin(2 * np.pi * np.cumsum(200 + 1400 * k ** 2) / SR) * 0.15
    return ((1 - k) * lows + k * highs) * k ** 2.2 * 0.5 + sweep * k ** 2

def whoosh(dur=0.7):
    n = int(dur * SR); t = np.arange(n) / SR
    return fft_filter(rng.standard_normal(n), lo=400, hi=5000) * np.sin(np.pi * t / dur) ** 2 * 0.35

# Re menor: i – VI – III – VII. Raíces y voces (midi).
DM = [(38, [62, 65, 69]), (34, [62, 65, 70]), (41, [60, 65, 69]), (36, [60, 64, 67])]
DMAJ = (38, [62, 66, 69, 74])
BAR = BEAT * 4

# ---------------- 1. La industria (0–10): sube de a poco
put(0.0, brass(hz(26), 10.5, bright=2, a=3.0), gain=0.55)            # pedal grave de Re
put(0.0, brass(hz(38), 10.5, bright=3, a=4.0), gain=0.25)
for i, at in enumerate([2.0, 3.83, 5.5, 7.17]):                       # un golpe por corte
    put(at, taiko(0.55 + i * 0.12), pan=(-0.2, 0.2)[i % 2])
k, at = 0, 3.0
while at < T_PROBLEMA:                                               # ostinato que entra
    root, ch = DM[int(at // (BAR * 2)) % 4]
    put(at, pluck_str(hz(ch[[0, 2, 1, 2][k % 4]] - 12)) * min(1, (at - 3) / 4) * 0.28, pan=0.35 if k % 2 else -0.35)
    k += 1; at += BEAT / 2

# ---------------- 2. El problema (10–21): tensión, ostinato en semicorcheas
for i, at in enumerate(np.arange(T_PROBLEMA, T_GIRO, BAR * 2)):
    root, ch = DM[i % 4]
    put(at, brass(hz(root), BAR * 2 + 0.3, bright=4 + i, a=0.6), gain=0.45)
    for m in ch: put(at, brass(hz(m - 12), BAR * 2 + 0.3, bright=3 + i, a=0.8), gain=0.12)
k, at = 0, T_PROBLEMA
while at < T_GIRO - 0.3:
    root, ch = DM[int((at - T_PROBLEMA) // (BAR * 2)) % 4]
    put(at, pluck_str(hz(ch[[0, 1, 2, 1][k % 4]])) * (0.22 + 0.2 * (at - T_PROBLEMA) / 11), pan=0.4 if k % 2 else -0.4)
    k += 1; at += BEAT / 4
for i, at in enumerate(np.arange(T_PROBLEMA, T_GIRO - 0.3, BEAT)):   # taikos en negras, más fuerte al final
    strong = i % 4 == 0
    put(at, taiko(0.35 + (0.35 if strong else 0) + i * 0.012, 52 if strong else 70), pan=0.15 if i % 2 else -0.15)
for at in (T_PROBLEMA + 11 / 3, T_PROBLEMA + 22 / 3):                # cortes del problema
    put(at - 0.35, whoosh(0.5)); put(at, boom(0.35))

# ---------------- 3. El giro (21–28): silencio tenso, subida y golpe con el logo
put(T_GIRO, brass(hz(50), T_LOGO - T_GIRO + 0.3, bright=1.5, a=1.5), gain=0.16)
put(T_GIRO, choir(hz(62), T_LOGO - T_GIRO, a=2.0), gain=0.25)
put(T_LOGO - 3.2, riser(3.2), gain=0.9)
put(T_LOGO, boom(1.0))
put(T_LOGO, taiko(1.2, 46))
root, ch = DMAJ
for m in ch: put(T_LOGO, brass(hz(m - 12), T_SOLUCION - T_LOGO + 1.0, bright=9, a=0.08), gain=0.14)
put(T_LOGO, brass(hz(root - 12), T_SOLUCION - T_LOGO + 1.0, bright=4, a=0.05), gain=0.5)
for m in (62, 66, 69): put(T_LOGO + 0.1, choir(hz(m), T_SOLUCION - T_LOGO + 1.2, a=0.4), gain=0.22)

# ---------------- 4. La plataforma (28–55): tema completo
EPIC = [(38, [62, 65, 69]), (34, [62, 65, 70]), (41, [60, 65, 69]), (36, [60, 64, 67])]
for i, at in enumerate(np.arange(T_SOLUCION, T_CIERRE, BAR)):
    root, ch = EPIC[i % 4]
    lift = min(1, (at - T_SOLUCION) / 6)
    put(at, brass(hz(root - 12), BAR + 0.25, bright=5, a=0.05), gain=0.42)
    for m in ch: put(at, brass(hz(m), BAR + 0.25, bright=7, a=0.12), gain=0.075 * lift, pan=(m % 3 - 1) * 0.4)
    for m in ch: put(at, choir(hz(m), BAR + 0.4, a=0.5), gain=0.11 * lift)
k, at = 0, T_SOLUCION
while at < T_CIERRE - 0.2:
    root, ch = EPIC[int((at - T_SOLUCION) // BAR) % 4]
    put(at, pluck_str(hz(ch[[0, 2, 1, 2, 0, 1, 2, 1][k % 8]] + (12 if k % 16 >= 8 else 0))) * 0.24, pan=0.45 if k % 2 else -0.45)
    k += 1; at += BEAT / 4
PATTERN = [1.0, 0, 0.45, 0.3, 0.8, 0, 0.45, 0.35]                    # taikos en corcheas
for i, at in enumerate(np.arange(T_SOLUCION, T_CIERRE - 0.2, BEAT / 2)):
    g = PATTERN[i % 8]
    if g: put(at, taiko(g * 0.75, 50 if g > 0.7 else 72), pan=(-0.25, 0.25)[i % 2])
for at in PASOS[1:]:                                                 # un acento por paso
    put(at - 0.4, whoosh(0.5), gain=0.8); put(at, boom(0.4))
# melodía de bronces (heroica), dos veces
MEL = [(0, 69, 1), (1, 74, 1), (2, 72, 0.5), (2.5, 70, 0.5), (3, 69, 1), (4, 65, 1.5), (5.5, 67, 0.5), (6, 69, 2),
       (8, 69, 1), (9, 74, 1), (10, 76, 1), (11, 77, 1), (12, 76, 1.5), (13.5, 74, 0.5), (14, 72, 2)]
for rep in (0, 1):
    base = T_SOLUCION + BAR * (2 + rep * 4)
    for b, m, d in MEL:
        put(base + b * BEAT, brass(hz(m), d * BEAT + 0.15, bright=9, a=0.06), gain=0.11 * (1 + 0.3 * rep), pan=-0.1)

# ---------------- 5. Cierre (55–62): resuelve en Re mayor
put(T_CIERRE - 1.6, riser(1.6), gain=0.6)
put(T_CIERRE, boom(0.9)); put(T_CIERRE, taiko(1.1, 46))
for m in DMAJ[1]:
    put(T_CIERRE, brass(hz(m - 12), DUR - T_CIERRE, bright=8, a=0.05), gain=0.13)
    put(T_CIERRE + 0.05, choir(hz(m), DUR - T_CIERRE, a=0.3), gain=0.18)
put(T_CIERRE, brass(hz(26), DUR - T_CIERRE, bright=3, a=0.05), gain=0.55)
for i, at in enumerate([T_CIERRE + 2.4, T_CIERRE + 2.4 + BEAT, T_CIERRE + 2.4 + BEAT * 1.5]):
    put(at, taiko(0.7 + 0.2 * i, 50))

# ---------------- reverb de sala y mezcla final
mix = np.stack([L, R])
ir_n = int(2.6 * SR); t = np.arange(ir_n) / SR
for ch in range(2):
    ir = rng.standard_normal(ir_n) * np.exp(-t * 2.4); ir[0] = 0
    ir = fft_filter(ir, hi=5000)
    size = 1 << int(np.ceil(np.log2(N + ir_n)))
    wet = np.fft.irfft(np.fft.rfft(mix[ch], size) * np.fft.rfft(ir, size), size)[:N]
    mix[ch] = mix[ch] + wet * (0.35 / np.abs(wet).max() * np.abs(mix[ch]).max())
tt = np.arange(N) / SR
mix *= np.clip(tt / 0.6, 0, 1) * np.clip((DUR - tt) / 2.5, 0, 1)
mix = np.tanh(mix / np.abs(mix).max() * 1.6) / np.tanh(1.6) * 0.9

w = wave.open('public/inst/musica-epica.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(mix.T, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
print('ok', mix.shape, 'pico', round(float(np.abs(mix).max()), 2))
