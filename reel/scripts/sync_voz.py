"""
Ubica cada frase de una voz de ElevenLabs en su escena del video institucional.
Uso: python3 scripts/sync_voz.py compradores
Lee public/inst/voz/<v>-raw.wav y <v>-words.json (faster-whisper) y escribe
public/inst/voz/<v>.wav con la duración exacta del video (62 s).
"""
import json, re, sys, unicodedata, wave
import numpy as np

DUR = 62.0
# (primeras palabras de la frase, segundo en que debe empezar a sonar)
PLAN = {
    'compradores': [('tu', 1.0), ('y tus', 4.5), ('pero', 10.2), ('pedir', 12.8), ('y al', 16.9), ('y si', 21.0), ('esto', 25.4),
                    ('busca', 28.5), ('conoce', 33.9), ('envia', 39.3), ('compara', 44.7), ('y segui', 50.1),
                    ('atar', 55.2), ('encontrar', 58.6)],
    'proveedores': [('fabricas', 1.0), ('ahora', 4.5), ('pero', 10.2), ('pedidos', 12.8), ('y cotizaciones', 16.9), ('y si', 21.0), ('esto', 25.4),
                    ('recibi solicitudes', 28.5), ('cotiza', 33.9), ('conversa', 39.3), ('gestiona', 44.7), ('y medi', 50.1),
                    ('atar', 55.0), ('recibi', 58.3)],
}

def norm(w):
    w = unicodedata.normalize('NFD', w.lower())
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in w if unicodedata.category(c) != 'Mn'))

v = sys.argv[1]
base = f'public/inst/voz/{v}'
words = json.load(open(f'{base}-words.json'))
w = wave.open(f'{base}-raw.wav'); SR = w.getframerate()
src = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float32) / 32768

# Índice de la primera palabra de cada frase, buscando en orden.
starts, j = [], 0
for key, _ in PLAN[v]:
    key = key.split()
    while [norm(x['w']) for x in words[j:j + len(key)]] != key:
        j += 1
    starts.append(j); j += 1

HOP = int(0.01 * SR)
ENV = np.sqrt(np.mean(src[:len(src) // HOP * HOP].reshape(-1, HOP) ** 2, axis=1))
SPEECH = ENV.max() * 0.04

def quiet_point(a, b):
    """Centro del tramo más silencioso entre el fin de una palabra y el inicio de la siguiente."""
    lo = max(0, int((a - 0.1) / 0.01)); hi = min(len(ENV) - 6, int((b + 0.15) / 0.01))
    if hi <= lo: return (a + b) / 2
    sm = np.convolve(ENV[lo:hi + 6], np.ones(6) / 6, mode='valid')
    return (lo + int(np.argmin(sm)) + 3) * 0.01

def onset_after(t):
    i = int(t / 0.01); above = np.nonzero(ENV[i:] > SPEECH)[0]
    return (i + int(above[0])) * 0.01 if len(above) else t

out = np.zeros(int(DUR * SR), dtype=np.float32)
prev_end = 0.0
for k, (a, (_, target)) in enumerate(zip(starts, PLAN[v])):
    t0 = quiet_point(words[a - 1]['e'], words[a]['s']) if a > 0 else 0.0
    t1 = quiet_point(words[starts[k + 1] - 1]['e'], words[starts[k + 1]]['s']) if k + 1 < len(starts) else len(src) / SR
    lead = onset_after(t0) - t0
    clip = src[int(t0 * SR):int(t1 * SR)].copy()
    f = int(0.012 * SR); clip[:f] *= np.linspace(0, 1, f); clip[-f:] *= np.linspace(1, 0, f)
    at = max(target - lead, prev_end + 0.15)
    i0 = int(at * SR); clip = clip[:max(0, len(out) - i0)]
    out[i0:i0 + len(clip)] += clip
    prev_end = at + len(clip) / SR
    text = ' '.join(x['w'] for x in words[a:(starts[k + 1] if k + 1 < len(starts) else len(words))])
    print('%5.2f -> %5.2f (fin %5.2f)  %s' % (words[a]['s'], at + lead, prev_end, text))

out *= 0.9 / max(1e-6, np.abs(out).max())
o = wave.open(f'{base}.wav', 'w'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(SR)
o.writeframes((out * 32767).astype('<i2').tobytes()); o.close()

# Tramos con voz (para bajar la música debajo): se unen los huecos < 0,6 s.
env = np.sqrt(np.mean(out[:len(out) // HOP * HOP].reshape(-1, HOP) ** 2, axis=1))
on = np.convolve(env > env.max() * 0.04, np.ones(5), 'same') > 0
tramos = []
for i in np.nonzero(on)[0] * 0.01:
    if tramos and i - tramos[-1][1] < 0.6: tramos[-1][1] = round(i, 2)
    else: tramos.append([round(i, 2), round(i, 2)])
print('tramos:', json.dumps(tramos))
