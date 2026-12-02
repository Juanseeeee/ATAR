"""
Arma el audio del video institucional de ATAR:
  1. Ubica cada frase de la voz nueva en el momento en que esa misma frase
     sonaba en el video original (y aparece su subtítulo).
  2. Genera una música nueva, sintetizada, que baja de volumen bajo la voz.
Salidas: voz-sincronizada.wav, musica.wav y mezcla.wav (48 kHz estéreo).
Uso: python3 build_audio.py   (requiere numpy; voz.wav y los *-words.json al lado)
"""
import json, re, wave, unicodedata
import numpy as np

SR = 48000
DUR = 143.97  # duración del video
N = int(SR * DUR)

def norm(w):
    w = unicodedata.normalize('NFD', w.lower())
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in w if unicodedata.category(c) != 'Mn'))

# ------------------------------------------------------------------ 1. voz
orig = json.load(open('orig-words.json'))
new = json.load(open('voz-words.json'))

# Frases de la voz nueva: cortan en cada punto final.
phrases, start = [], 0
for i, w in enumerate(new):
    if w['w'].endswith('.') or i == len(new) - 1:
        phrases.append((start, i)); start = i + 1

# Para cada frase, el momento en que arrancaba en el original: se busca hacia
# adelante la primera palabra (y la segunda, si hace falta desempatar).
cursor, plan = 0, []
for a, b in phrases:
    first = norm(new[a]['w']); second = norm(new[a + 1]['w']) if a + 1 <= b else ''
    hit = None
    for j in range(cursor, len(orig)):
        if norm(orig[j]['w']) == first and (not second or j + 1 >= len(orig) or norm(orig[j + 1]['w'])[:3] == second[:3]):
            hit = j; break
    if hit is None and a + 2 <= b:
        # El transcriptor a veces oye distinta la primera palabra ("Atar" / "Acar"):
        # se prueba con la segunda y la tercera.
        third = norm(new[a + 2]['w'])
        for j in range(cursor + 1, len(orig) - 1):
            if norm(orig[j]['w']) == second and norm(orig[j + 1]['w']) == third:
                hit = j - 1; break
    if hit is None:  # sin coincidencia: sigue a continuación de la anterior
        at = None  # se resuelve al ubicarla
    else:
        at = orig[hit]['s']; cursor = hit + 1
    plan.append({'a': a, 'b': b, 'at': at, 'matched': hit is not None,
                 'text': ' '.join(w['w'] for w in new[a:b + 1])})

w = wave.open('voz.wav'); vsr = w.getframerate()
voice_src = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float32) / 32768
def resample(x, src, dst):
    return np.interp(np.arange(int(len(x) * dst / src)) * src / dst, np.arange(len(x)), x).astype(np.float32)

# Envolvente de la voz (ventanas de 10 ms) para ubicar silencios reales.
HOP = int(0.01 * vsr)
ENV = np.sqrt(np.mean(voice_src[:len(voice_src) // HOP * HOP].reshape(-1, HOP) ** 2, axis=1))
SPEECH = max(0.004, ENV.max() * 0.04)

def quiet_point(word_end, next_start):
    """Centro del tramo más silencioso alrededor del límite entre dos frases."""
    lo = max(0, int((word_end - 0.15) / 0.01)); hi = min(len(ENV) - 6, int((next_start + 0.25) / 0.01))
    if hi <= lo:
        return (word_end + next_start) / 2
    smooth = np.convolve(ENV[lo:hi + 6], np.ones(6) / 6, mode='valid')  # 60 ms
    return (lo + int(np.argmin(smooth)) + 3) * 0.01

def onset_after(start):
    """Primer instante con voz a partir de `start`."""
    i = int(start / 0.01)
    above = np.nonzero(ENV[i:] > SPEECH)[0]
    return (i + int(above[0])) * 0.01 if len(above) else start

voice = np.zeros(N, dtype=np.float32)
prev_end = 0.0
for k, p in enumerate(plan):
    # El corte va en el punto más silencioso entre esta frase y la vecina. No se
    # usan los tiempos del transcriptor tal cual: suelen dar por terminada una
    # palabra antes de que se apague, y el corte se comía el final.
    t0 = quiet_point(new[p['a'] - 1]['e'], new[p['a']]['s']) if p['a'] > 0 else 0.0
    t1 = quiet_point(new[p['b']]['e'], new[p['b'] + 1]['s']) if p['b'] + 1 < len(new) else len(voice_src) / vsr
    lead = onset_after(t0) - t0  # silencio previo incluido en el recorte
    clip = resample(voice_src[int(t0 * vsr):int(t1 * vsr)], vsr, SR)
    fade = int(0.012 * SR); clip[:fade] *= np.linspace(0, 1, fade); clip[-fade:] *= np.linspace(1, 0, fade)
    target = p['at'] if p['at'] is not None else prev_end + 0.3 + lead
    at = max(target - lead, prev_end)  # nunca se pisa con la frase anterior
    i0 = int(at * SR); clip = clip[:max(0, N - i0)]
    voice[i0:i0 + len(clip)] += clip
    p['len'] = len(clip) / SR; p['placed'] = at + lead; prev_end = at + len(clip) / SR
    p['cut'] = (t0, t1, float(ENV[min(len(ENV) - 1, int(t1 / 0.01))] / ENV.max()))
    print('%6.2f -> %6.2f %s %s' % (new[p['a']]['s'], p['placed'], ' ' if p['matched'] else '?', p['text'][:70]))
voice *= 0.89 / max(1e-6, np.abs(voice).max())

# ---------------------------------------------------------------- 2. música
BPM = 96.0
BEAT = 60 / BPM
BAR = BEAT * 4
t = np.arange(N) / SR
rng = np.random.default_rng(11)
L = np.zeros(N, dtype=np.float32); R = np.zeros(N, dtype=np.float32)

def add(buf_l, buf_r, at, sig, pan=0.0):
    i0 = int(at * SR)
    if i0 >= N or i0 < 0: return
    sig = sig[:N - i0]
    buf_l[i0:i0 + len(sig)] += sig * min(1.0, 1 - pan)
    buf_r[i0:i0 + len(sig)] += sig * min(1.0, 1 + pan)

def lowpass(x, cut):
    k = 1 - np.exp(-2 * np.pi * cut / SR); y = np.empty_like(x); acc = 0.0
    for i in range(len(x)):
        acc += k * (x[i] - acc); y[i] = acc
    return y

def hz(midi): return 440.0 * 2 ** ((midi - 69) / 12)

# Re mayor: I – V – vi – IV, dos compases por acorde (5 s cada uno).
CHORDS = [(50, [62, 66, 69, 73]), (45, [61, 64, 69, 76]), (47, [62, 66, 71, 74]), (43, [62, 67, 71, 74])]
STEP = BAR * 2
# Secciones del video: apertura, historia, plataforma, cierre.
INTRO, STORY, DEMO, OUTRO = 0.0, 10.0, 36.0, 133.5

def env_section(start, end, fade_in=1.5, fade_out=1.5):
    e = np.clip((t - start) / fade_in, 0, 1) * np.clip((end - t) / fade_out, 0, 1)
    return e.astype(np.float32)

# --- colchón de acordes (siempre presente, respira lento)
for n in range(int(DUR / STEP) + 1):
    at = n * STEP; root, notes = CHORDS[n % 4]
    if at >= OUTRO: root, notes = CHORDS[0]
    length = int((STEP + 1.2) * SR); tt = np.arange(length) / SR
    e = np.minimum(tt / 1.2, 1) * np.minimum((STEP + 1.2 - tt) / 1.2, 1)
    for i, m in enumerate(notes):
        f = hz(m)
        tone = sum(np.sin(2 * np.pi * f * (1 + d) * tt + ph) for d, ph in [(-0.003, 0.0), (0.0, 1.3), (0.003, 2.1)])
        tone += 0.35 * np.sin(2 * np.pi * 2 * f * tt)
        add(L, R, at, (tone * e * 0.022).astype(np.float32), pan=(-0.5, 0.5, -0.2, 0.2)[i])
    add(L, R, at, (np.sin(2 * np.pi * hz(root - 12) * tt) * e * 0.09).astype(np.float32))

# --- arpegio de pulsos: entra con la historia y sigue en la plataforma
def pluck(f, length=0.42):
    tt = np.arange(int(length * SR)) / SR
    return ((np.sin(2 * np.pi * f * tt) + 0.4 * np.sin(2 * np.pi * 2 * f * tt) + 0.15 * np.sin(2 * np.pi * 3 * f * tt)) * np.exp(-tt * 9) * np.minimum(tt / 0.004, 1)).astype(np.float32)

PATTERN = [0, 2, 1, 3, 2, 1, 3, 2]
step8 = BEAT / 2
k = 0
at = STORY
while at < OUTRO:
    chord = CHORDS[int(at // STEP) % 4][1]
    note = chord[PATTERN[k % 8]] + (12 if at >= DEMO and k % 16 >= 8 else 0)
    level = 0.05 if at < DEMO else 0.075
    level *= min(1.0, (at - STORY) / 4)
    add(L, R, at, pluck(hz(note)) * level, pan=0.45 if k % 2 else -0.45)
    k += 1; at += step8

# --- ritmo: bombo suave y hi-hat, solo durante la plataforma, con respiros
def kick():
    tt = np.arange(int(0.32 * SR)) / SR
    return (np.sin(2 * np.pi * (48 * tt + 38 * (1 - np.exp(-tt * 28)) / 28)) * np.exp(-tt * 12)).astype(np.float32)
def hat(open_=False):
    n = int((0.11 if open_ else 0.04) * SR); x = rng.standard_normal(n).astype(np.float32)
    x = x - lowpass(x, 6000)
    return x * np.exp(-np.arange(n) / SR * (22 if open_ else 70)).astype(np.float32)
def clap():
    n = int(0.16 * SR); x = rng.standard_normal(n).astype(np.float32); x = lowpass(x, 3200) - lowpass(x, 700)
    return x * np.exp(-np.arange(n) / SR * 26).astype(np.float32)

KICK, HAT, HATO, CLAP = kick(), hat(), hat(True), clap()
beat = 0
at = DEMO
while at < OUTRO - 0.2:
    bar = int((at - DEMO) // BAR)
    fill_in = min(1.0, (at - DEMO) / 6)            # el ritmo entra de a poco
    drop = 0.0 if bar % 16 == 15 else 1.0          # un compás de respiro cada 16
    pos = beat % 4
    if pos in (0, 2) or (pos == 3 and bar % 4 == 3 and False):
        add(L, R, at, KICK * 0.42 * fill_in * drop)
    if pos in (1, 3) and at > DEMO + 10:
        add(L, R, at, CLAP * 0.16 * drop, pan=0.1)
    add(L, R, at + BEAT / 2, HAT * 0.07 * fill_in * drop, pan=0.3)
    if at > DEMO + 20:
        add(L, R, at, HAT * 0.04 * drop, pan=-0.3)
        if pos == 3: add(L, R, at + BEAT * 0.75, HATO * 0.045 * drop, pan=0.25)
    beat += 1; at += BEAT

# --- bajo con movimiento durante la plataforma
at = DEMO; k = 0
while at < OUTRO:
    root = CHORDS[int(at // STEP) % 4][0]
    tt = np.arange(int(step8 * 0.95 * SR)) / SR
    f = hz(root - 12 if k % 4 != 3 else root - 5)
    add(L, R, at, (np.sin(2 * np.pi * f * tt) * np.exp(-tt * 5) * np.minimum(tt / 0.006, 1) * 0.16 * min(1.0, (at - DEMO) / 6)).astype(np.float32))
    k += 1; at += step8

# --- melodía sencilla (campana), una frase cada cuatro acordes en la plataforma
MELODY = [(0, 78), (1.5, 76), (2, 74), (4, 73), (5.5, 74), (6, 76), (8, 78), (9.5, 81), (10, 78), (12, 76)]
def bell(f, length=1.6):
    tt = np.arange(int(length * SR)) / SR
    return ((np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * 2.01 * f * tt) + 0.12 * np.sin(2 * np.pi * 3.02 * f * tt)) * np.exp(-tt * 3.2) * np.minimum(tt / 0.006, 1)).astype(np.float32)
cycle = STEP * 4
at = DEMO + cycle
while at < OUTRO - 6:
    for beats, note in MELODY:
        add(L, R, at + beats * BEAT, bell(hz(note)) * 0.045, pan=-0.15)
    at += cycle * 2

# --- transiciones: barridos antes de cada cambio de sección y golpe suave al entrar
def riser(length):
    n = int(length * SR); x = rng.standard_normal(n).astype(np.float32); y = np.empty(n, dtype=np.float32); acc = 0.0
    cuts = 300 + 6000 * (np.arange(n) / n) ** 2
    ks = 1 - np.exp(-2 * np.pi * cuts / SR)
    for i in range(n):
        acc += ks[i] * (x[i] - acc); y[i] = acc
    return y * (np.arange(n) / n) ** 2
def impact():
    tt = np.arange(int(1.8 * SR)) / SR
    return (np.sin(2 * np.pi * (40 * tt + 30 * (1 - np.exp(-tt * 14)) / 14)) * np.exp(-tt * 3)).astype(np.float32)
for at in (STORY, DEMO, OUTRO):
    add(L, R, at - 2.0, riser(2.0) * 0.12)
    add(L, R, at, impact() * 0.3)

# --- cierre: acorde final que resuelve, con campanas ascendentes
for i, m in enumerate([74, 78, 81, 86]):
    add(L, R, OUTRO + 0.4 + i * BEAT, bell(hz(m), 3.5) * 0.07, pan=(-0.3, 0.3, -0.1, 0.1)[i])

music = np.stack([L, R])
# Fundidos de entrada y salida.
music *= np.clip(t / 1.5, 0, 1) * np.clip((DUR - t) / 3.0, 0, 1)
music *= 0.5 / max(1e-6, np.abs(music).max())

# ------------------------------------------------- 3. mezcla con atenuación
# La música baja cuando hay voz: envolvente de la voz, suavizada.
win = int(0.05 * SR)
env = np.sqrt(np.convolve(voice ** 2, np.ones(win) / win, mode='same'))
gate = (env > 0.02).astype(np.float32)
hold = int(0.35 * SR)  # no vuelve a subir en las pausas cortas
gate = np.minimum(1, np.convolve(gate, np.ones(hold), mode='same'))
smooth = int(0.25 * SR)
gate = np.convolve(gate, np.ones(smooth) / smooth, mode='same')
duck = 1 - 0.62 * gate  # hasta -8,4 dB bajo la voz
mix = np.stack([voice + music[0] * duck, voice + music[1] * duck])
mix = np.tanh(mix * 1.05)
mix *= 0.93 / np.abs(mix).max()

def write(name, data):
    data = np.atleast_2d(data)
    if data.shape[0] == 1: data = np.repeat(data, 2, axis=0)
    w = wave.open(name, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(data.T, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
write('voz-sincronizada.wav', voice); write('musica.wav', music); write('mezcla.wav', mix)
json.dump([{'texto': p['text'], 'voz_original': new[p['a']]['s'], 'en_video': round(p['placed'], 2)} for p in plan], open('sincronizacion.json', 'w'), ensure_ascii=False, indent=1)
loud = [(round(p['cut'][1], 2), round(p['cut'][2], 3), p['text'][-22:]) for p in plan if p['cut'][2] > 0.05]
print('cortes con voz todavía sonando:', loud)
unmatched = [p['text'] for p in plan if not p['matched']]
print('frases:', len(plan), '| sin coincidencia:', unmatched)
print('pico voz %.2f | pico música %.2f | fin de la voz %.1f s' % (np.abs(voice).max(), np.abs(music).max(), prev_end))
