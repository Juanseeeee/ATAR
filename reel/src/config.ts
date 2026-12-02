/**
 * Todo lo editable del reel está acá: tiempos, colores, textos e imágenes.
 * Los tiempos van en segundos; FPS convierte a cuadros.
 */
export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

/** Inicio y duración de cada escena, en segundos. Deben encadenarse sin huecos. */
export const SCENES = {
  industria: { from: 0, dur: 4 },
  problema: { from: 4, dur: 6 },
  resumen: { from: 10, dur: 3 },
  pregunta: { from: 13, dur: 3 },
  logo: { from: 16, dur: 4 },
  solucion: { from: 20, dur: 6 },
  cierre: { from: 26, dur: 4 },
} as const;

export const TOTAL_SECONDS = 30;

export const COLORS = {
  azul: '#1847ff', // Azul ATAR
  azulElectrico: '#4f7bff', // acento
  azulOscuro: '#0b1f66',
  noche: '#04060b',
  blanco: '#ffffff',
  gris: '#8a94a8', // gris industrial
  grisClaro: '#f2f5fc',
};

export const TEXTOS = {
  industria: { lineas: ['LA INDUSTRIA', 'DE LA RAFIA'], remate: 'MUEVE MILLONES.' },
  problema: ['PROVEEDORES\nPOR UN LADO.', 'COMPRADORES\nPOR OTRO.', 'COTIZACIONES\nDISPERSAS POR\nTODOS LADOS.'],
  resumen: { a: ['UNA INDUSTRIA', 'ENORME.'], b: ['UNA BÚSQUEDA', 'DEMASIADO', 'COMPLICADA.'] },
  pregunta: ['¿Y SI TODA', 'LA INDUSTRIA', 'ESTUVIERA EN', 'UN SOLO LUGAR?'],
  logo: { marca: 'ATAR', bajada: ['El punto de encuentro', 'de la industria de la rafia.'] },
  solucion: [
    { palabra: 'BUSCÁ.', detalle: 'Categorías · Productos · Proveedores', pantalla: 'screens/buscar.png' },
    { palabra: 'ENCONTRÁ.', detalle: 'Fabricantes y proveedores de la industria', pantalla: 'screens/encontrar.png' },
    { palabra: 'COTIZÁ.', detalle: 'Solicitudes · Cotizaciones · Propuestas', pantalla: 'screens/cotizar.png' },
  ],
  cierre: { marca: 'ATAR', lema: ['Más industria.', 'Más oportunidades.'], bajada: ['El punto de encuentro', 'de la industria de la rafia.'] },
};

/** Fotos de la apertura, en orden. Un segundo cada una. */
export const FOTOS_INDUSTRIA = ['img/bigbags.png', 'img/maquinariaweb.png', 'img/sacos.png', 'img/cuerdas.png'];
export const FOTO_CIERRE = 'img/bolsaspp.png';

/** Volumen de las pistas (0 a 1). Bajá la música si después va una voz encima. */
export const AUDIO = { musica: 0.75, sfx: 0.85 };
