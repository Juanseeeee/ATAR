import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { fontFamily } from '../ui';

/**
 * Video "Últimos cambios en la web": cada escena muestra la pantalla en un
 * marco de navegador y, a la izquierda, qué cambió y por qué.
 * Capturas en public/cambios (1440×900 a 1,5x).
 */

export const CW = 1920;
export const CH = 1080;
export const CFPS = 30;

const INTRO = 3 * CFPS;
const ESCENA = 6 * CFPS;
const OUTRO = 5 * CFPS;

type Toma = { src: string; etiqueta?: string; bandera?: string; /** Punto de foco del zoom (0-1). */ foco?: [number, number] };
type Escena = { titulo: string; porque: string; tomas: Toma[] };

export const ESCENAS: Escena[] = [
  {
    titulo: 'Pantalla de bienvenida',
    porque: 'Es lo primero que ve un visitante. Ahora presenta ATAR y pide el país como un paso previo, no como un formulario.',
    tomas: [{ src: 'cambios/01-intro.png' }, { src: 'cambios/02-bienvenida.png' }],
  },
  {
    titulo: 'Cada país, sus nombres',
    porque: 'Un mismo producto se llama distinto en cada país: maxisaco en México, bolsón en Argentina. Cada usuario ve los nombres que usa.',
    tomas: [
      { src: 'cambios/04-categorias-ar.png', etiqueta: 'Argentina', bandera: 'cambios/ar.png', foco: [0.5, 0.55] },
      { src: 'cambios/04b-categorias-mx.png', etiqueta: 'México', bandera: 'cambios/mx.png', foco: [0.5, 0.55] },
    ],
  },
  {
    titulo: 'Nuevo inicio',
    porque: 'El mensaje primero, la marca a la derecha y un acceso por perfil: se entiende qué es ATAR y por dónde entrar.',
    tomas: [{ src: 'cambios/03-hero.png', foco: [0.4, 0.45] }],
  },
  {
    titulo: 'Productos y Proveedores, un mismo lenguaje',
    porque: 'Los dos encabezados comparten título, buscador y sugerencias: el usuario aprende una sola vez cómo buscar.',
    tomas: [{ src: 'cambios/07-productos-hero.png' }, { src: 'cambios/10-proveedores-hero.png' }],
  },
  {
    titulo: 'Familias de productos',
    porque: 'Las mismas ilustraciones del inicio en toda la web: más reconocible y más limpio que fotos genéricas.',
    tomas: [{ src: 'cambios/08-familias.png', foco: [0.5, 0.4] }],
  },
  {
    titulo: 'Proveedores con identidad',
    porque: 'Portada, logo, verificación y productos clave en una tarjeta: genera confianza y lleva directo a la ficha.',
    tomas: [{ src: 'cambios/09-proveedores-cards.png', foco: [0.5, 0.3] }, { src: 'cambios/11-destacados.png', foco: [0.7, 0.45] }],
  },
  {
    titulo: 'Cómo funciona, con imágenes reales',
    porque: 'Cada paso tiene su imagen: buscar, comparar, cotizar y cerrar el negocio se entienden de un vistazo.',
    tomas: [{ src: 'cambios/12-pasos.png', foco: [0.5, 0.6] }, { src: 'cambios/13-perfiles.png', foco: [0.5, 0.4] }],
  },
  {
    titulo: 'También dentro de la plataforma',
    porque: 'El panel del comprador usa los mismos íconos y los nombres del país elegido, no solo la web pública.',
    tomas: [{ src: 'cambios/14-comprador.png', etiqueta: 'México', bandera: 'cambios/mx.png', foco: [0.5, 0.35] }],
  },
  {
    titulo: 'Marcas de ejemplo',
    porque: 'Reemplazamos nombres de empresas reales por marcas ficticias: no se usan marcas de terceros sin autorización.',
    tomas: [{ src: 'cambios/06-marcas.png', foco: [0.5, 0.48] }],
  },
];

export const TOTAL_CAMBIOS = INTRO + ESCENAS.length * ESCENA + OUTRO;

const C = { noche: '#070d24', tinta: '#0b1533', azul: '#1f5bff', celeste: '#7da2ff', blanco: '#ffffff' };

function Fondo() {
  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${C.noche} 0%, ${C.tinta} 55%, #0f2266 100%)` }}>
      <AbsoluteFill
        style={{ background: 'radial-gradient(60% 50% at 85% 20%, rgba(31,91,255,0.35) 0%, transparent 70%), radial-gradient(50% 40% at 10% 90%, rgba(31,91,255,0.22) 0%, transparent 70%)' }}
      />
      <AbsoluteFill style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)', backgroundSize: '28px 28px' }} />
    </AbsoluteFill>
  );
}

function Logo({ size = 44 }: { size?: number }) {
  return <Img src={staticFile('cambios/logo-blanco.png')} style={{ width: size, height: size, objectFit: 'contain' }} />;
}

function Intro() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f, fps, config: { damping: 14 } });
  const salida = interpolate(f, [INTRO - 15, INTRO], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily, color: C.blanco, opacity: salida }}>
      <div style={{ transform: `scale(${0.6 + 0.4 * s})`, opacity: s }}>
        <Logo size={110} />
      </div>
      <div style={{ marginTop: 36, fontSize: 30, letterSpacing: '0.42em', fontWeight: 700, color: C.celeste, opacity: interpolate(f, [12, 30], [0, 1], { extrapolateRight: 'clamp' }) }}>
        ATAR
      </div>
      <div
        style={{
          marginTop: 28,
          fontSize: 76,
          fontWeight: 800,
          letterSpacing: '-0.03em',
          opacity: interpolate(f, [20, 40], [0, 1], { extrapolateRight: 'clamp' }),
          transform: `translateY(${interpolate(f, [20, 40], [24, 0], { extrapolateRight: 'clamp' })}px)`,
        }}
      >
        Últimos cambios en la web
      </div>
      <div style={{ marginTop: 18, fontSize: 30, color: 'rgba(255,255,255,0.65)', opacity: interpolate(f, [34, 54], [0, 1], { extrapolateRight: 'clamp' }) }}>
        Qué cambiamos y por qué
      </div>
    </AbsoluteFill>
  );
}

function Navegador({ tomas }: { tomas: Toma[] }) {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const entrada = spring({ frame: f - 6, fps, config: { damping: 18 } });
  const salida = interpolate(f, [ESCENA - 12, ESCENA], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const ancho = 1120;
  const alto = Math.round((ancho * 900) / 1440);
  const porToma = ESCENA / tomas.length;
  return (
    <div
      style={{
        position: 'absolute',
        right: 90,
        top: (CH - alto - 46) / 2,
        width: ancho,
        borderRadius: 18,
        overflow: 'hidden',
        background: '#fff',
        boxShadow: '0 40px 100px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.12)',
        opacity: entrada * salida,
        transform: `translateX(${(1 - entrada) * 120}px) scale(${0.96 + 0.04 * entrada})`,
      }}
    >
      {/* Barra del navegador */}
      <div style={{ height: 46, background: '#eef1f7', display: 'flex', alignItems: 'center', gap: 9, padding: '0 18px' }}>
        {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
          <span key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c }} />
        ))}
        <span style={{ marginLeft: 18, flex: 1, height: 26, borderRadius: 8, background: '#fff', fontFamily, fontSize: 15, color: '#6b7489', display: 'flex', alignItems: 'center', paddingLeft: 14 }}>
          atar.com.ar
        </span>
      </div>
      <div style={{ position: 'relative', width: ancho, height: alto, overflow: 'hidden' }}>
        {tomas.map((toma, i) => {
          const desde = i * porToma;
          const local = f - desde;
          const visible =
            i === 0
              ? interpolate(f, [porToma - 10, porToma + 5], [1, tomas.length > 1 ? 0 : 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
              : interpolate(local, [-10, 5], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const zoom = interpolate(local, [0, porToma + 15], [1.0, 1.06], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const [fx, fy] = toma.foco ?? [0.5, 0.5];
          return (
            <AbsoluteFill key={toma.src} style={{ opacity: visible }}>
              <Img
                src={staticFile(toma.src)}
                style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${zoom})`, transformOrigin: `${fx * 100}% ${fy * 100}%` }}
              />
              {toma.etiqueta ? (
                <div
                  style={{
                    position: 'absolute',
                    right: 22,
                    bottom: 22,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 20px',
                    borderRadius: 999,
                    background: 'rgba(11,21,51,0.88)',
                    color: '#fff',
                    fontFamily,
                    fontSize: 24,
                    fontWeight: 700,
                    boxShadow: '0 12px 30px rgba(0,0,0,0.35)',
                    transform: `translateY(${interpolate(local, [0, 12], [20, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}px)`,
                  }}
                >
                  {toma.bandera ? <Img src={staticFile(toma.bandera)} style={{ width: 36, height: 24, borderRadius: 4, objectFit: 'cover' }} /> : null}
                  {toma.etiqueta}
                </div>
              ) : null}
            </AbsoluteFill>
          );
        })}
      </div>
    </div>
  );
}

function Texto({ indice, escena }: { indice: number; escena: Escena }) {
  const f = useCurrentFrame();
  const aparece = (d: number) => ({
    opacity: interpolate(f, [d, d + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) *
      interpolate(f, [ESCENA - 12, ESCENA], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    transform: `translateY(${interpolate(f, [d, d + 14], [26, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}px)`,
  });
  return (
    <div style={{ position: 'absolute', left: 100, top: 0, bottom: 0, width: 560, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily, color: C.blanco }}>
      <div style={{ ...aparece(0), fontSize: 22, fontWeight: 700, letterSpacing: '0.3em', color: C.celeste }}>
        {String(indice + 1).padStart(2, '0')} / {String(ESCENAS.length).padStart(2, '0')}
      </div>
      <div style={{ ...aparece(6), marginTop: 22, fontSize: 58, fontWeight: 800, lineHeight: 1.05, letterSpacing: '-0.03em' }}>{escena.titulo}</div>
      <div style={{ ...aparece(16), marginTop: 40, display: 'flex', alignItems: 'center', gap: 12, fontSize: 20, fontWeight: 700, letterSpacing: '0.24em', color: C.celeste }}>
        <span style={{ width: 34, height: 3, borderRadius: 2, background: C.azul }} />
        POR QUÉ
      </div>
      <div style={{ ...aparece(22), marginTop: 16, fontSize: 30, lineHeight: 1.45, color: 'rgba(255,255,255,0.82)', fontWeight: 500 }}>{escena.porque}</div>
    </div>
  );
}

function Progreso() {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, TOTAL_CAMBIOS - INTRO - OUTRO], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 100, right: 90, bottom: 54, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.12)' }}>
      <div style={{ width: `${p * 100}%`, height: '100%', borderRadius: 2, background: C.azul }} />
    </div>
  );
}

function Outro() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f, fps, config: { damping: 16 } });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily, color: C.blanco, opacity: s }}>
      <Logo size={96} />
      <div style={{ marginTop: 40, fontSize: 64, fontWeight: 800, letterSpacing: '-0.03em', textAlign: 'center', lineHeight: 1.1 }}>
        El punto de encuentro de la
        <br />
        <span style={{ color: C.celeste }}>industria de la rafia.</span>
      </div>
      <div style={{ marginTop: 30, fontSize: 28, color: 'rgba(255,255,255,0.65)' }}>Una web más clara, más confiable y hablada en el idioma de cada país.</div>
    </AbsoluteFill>
  );
}

export const Cambios = () => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: C.noche }}>
      <Fondo />
      <Audio
        src={staticFile('inst/musica-epica.wav')}
        volume={(f) =>
          0.32 *
          interpolate(f, [0, fps], [0, 1], { extrapolateRight: 'clamp' }) *
          interpolate(f, [TOTAL_CAMBIOS - 2 * fps, TOTAL_CAMBIOS], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        }
      />
      <Sequence durationInFrames={INTRO}>
        <Intro />
      </Sequence>
      {ESCENAS.map((escena, i) => (
        <Sequence key={escena.titulo} durationInFrames={ESCENA} from={INTRO + i * ESCENA}>
          <Texto escena={escena} indice={i} />
          <Navegador tomas={escena.tomas} />
        </Sequence>
      ))}
      <Sequence durationInFrames={TOTAL_CAMBIOS - INTRO - OUTRO} from={INTRO}>
        <Progreso />
      </Sequence>
      <Sequence from={TOTAL_CAMBIOS - OUTRO}>
        <Outro />
      </Sequence>
    </AbsoluteFill>
  );
};
