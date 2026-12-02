/**
 * Videos institucionales horizontales (1920×1080). Comparten estructura y
 * tiempos, así la música y la voz encajan igual en los tres; cambia el
 * contenido de cada versión. Todo lo editable está acá.
 */
export const FPS = 30;
export const W = 1920;
export const H = 1080;
export const TOTAL = 62 * FPS;

/** Escenas en cuadros (iguales en todas las versiones). */
export const S = {
  industria: { from: 0, dur: 300 },
  problema: { from: 300, dur: 330 },
  giro: { from: 630, dur: 210 },
  solucion: { from: 840, dur: 810 },
  cierre: { from: 1650, dur: 210 },
} as const;

export const C = {
  azul: '#1847ff',
  azulElectrico: '#4f7bff',
  azulOscuro: '#0b1f66',
  noche: '#04060b',
  blanco: '#ffffff',
  gris: '#9aa3b8',
};

export const MUSICA = 'inst/musica-epica.wav';
export const BAJADA = 'El punto de encuentro de la industria de la rafia.';

export type Chip = { etiqueta: 'MAIL' | 'PDF' | 'TEL' | 'XLS' | 'COT'; texto: string };

export type Variante = {
  apertura: { tomas: { src: string; dur: number }[]; lineas: [string, string] };
  problema: { src: string; texto: string }[];
  chips: Chip[];
  pregunta: [string, string];
  /** `inicio`: cuadros a saltear de la grabación (la carga de la página). */
  pasos: { palabra: string; detalle: string; ui: string; fondo: string; inicio?: number }[];
  cierre: { tomas: [string, string]; lema: string };
  /** Voz en off ya generada (opcional): public/inst/... */
  voz?: string;
  /** Segundos en que suena la voz (los da scripts/sync_voz.py); ahí baja la música. */
  vozTramos?: [number, number][];
};

const v = (n: string) => `inst/v/${n}.mp4`;

/* ------------------------------------------------------------ general */
export const GENERAL: Variante = {
  apertura: {
    tomas: [
      { src: v('granulos'), dur: 60 },
      { src: v('tejeduria'), dur: 55 },
      { src: v('cintas'), dur: 50 },
      { src: v('tela-produccion'), dur: 50 },
      { src: v('autoelevador2'), dur: 85 },
    ],
    lineas: ['La industria de la rafia', 'nunca se detiene.'],
  },
  problema: [
    { src: v('operario'), texto: 'Pero comprar y vender\nsigue siendo lento.' },
    { src: v('camiones'), texto: 'Llamadas, mails,\nplanillas y PDFs.' },
    { src: v('autoelevador3'), texto: 'Cotizaciones que\nnunca se comparan.' },
  ],
  chips: [
    { etiqueta: 'MAIL', texto: 'RE: RE: Precio rollos PP' },
    { etiqueta: 'PDF', texto: 'Catalogo_2023_FINAL.pdf' },
    { etiqueta: 'TEL', texto: 'Llamada perdida (3)' },
    { etiqueta: 'XLS', texto: 'Proveedores_v7.xlsx' },
    { etiqueta: 'COT', texto: 'Cotización_0231 — ¿cuál era?' },
    { etiqueta: 'MAIL', texto: 'Cotización adjunta (v3)' },
    { etiqueta: 'PDF', texto: 'Presupuesto-final2.pdf' },
    { etiqueta: 'COT', texto: 'Vence hoy — sin respuesta' },
    { etiqueta: 'TEL', texto: 'Buzón de voz lleno' },
  ],
  pregunta: ['¿Y si toda la industria', 'estuviera conectada?'],
  pasos: [
    { palabra: 'Buscá.', detalle: 'Productos, categorías y proveedores de toda la industria.', ui: v('ui-buscar'), fondo: v('film') },
    { palabra: 'Pedí cotización.', detalle: 'Elegí el producto, cargá las especificaciones y enviá.', ui: v('ui-solicitud'), fondo: v('rodillos') },
    { palabra: 'Cotizá.', detalle: 'Los proveedores reciben la solicitud y responden al instante.', ui: v('ui-cotizar'), fondo: v('maquinaria') },
    { palabra: 'Compará y elegí.', detalle: 'Todas las propuestas, lado a lado.', ui: v('ui-comparar'), fondo: v('telar') },
    { palabra: 'Seguí cada pedido.', detalle: 'De la orden a la entrega, con cada etapa a la vista.', ui: v('ui-pedidos'), fondo: v('autoelevador') },
  ],
  cierre: { tomas: [v('linea-textil'), v('deposito')], lema: 'Solicitar. Cotizar. Concretar.' },
};

/* ------------------------------------------------------------ compradores */
export const COMPRADORES: Variante = {
  apertura: {
    tomas: [
      { src: v('tejeduria'), dur: 60 },
      { src: v('granulos'), dur: 55 },
      { src: v('tela-produccion'), dur: 50 },
      { src: v('cintas'), dur: 50 },
      { src: v('autoelevador3'), dur: 85 },
    ],
    lineas: ['Tu producción no puede frenar.', 'Tus insumos, tampoco.'],
  },
  problema: [
    { src: v('autoelevador'), texto: 'Buscar proveedores\nlleva días.' },
    { src: v('operario'), texto: 'Pedir precio\nuno a uno.' },
    { src: v('autoelevador2'), texto: 'Y comparar todo\nen una planilla.' },
  ],
  chips: [
    { etiqueta: 'MAIL', texto: 'Consulta precio Big Bags' },
    { etiqueta: 'TEL', texto: 'Proveedor no atiende' },
    { etiqueta: 'PDF', texto: 'Lista_de_precios_vieja.pdf' },
    { etiqueta: 'MAIL', texto: 'RE: ¿Tienen stock?' },
    { etiqueta: 'XLS', texto: 'Comparativa_cotizaciones.xlsx' },
    { etiqueta: 'COT', texto: 'Presupuesto 1 de 4' },
    { etiqueta: 'TEL', texto: 'Llamada perdida (2)' },
    { etiqueta: 'COT', texto: '¿Cuál conviene?' },
    { etiqueta: 'MAIL', texto: 'Sin respuesta hace 5 días' },
  ],
  pregunta: ['¿Y si pudieras cotizar', 'con toda la industria a la vez?'],
  pasos: [
    { palabra: 'Buscá.', detalle: 'Productos y proveedores de toda la industria, en un solo lugar.', ui: v('ui-buscar'), fondo: v('film') },
    { palabra: 'Conocé al proveedor.', detalle: 'Qué fabrica, dónde está y cómo trabaja, antes de elegir.', ui: v('ui-c-ficha'), fondo: v('maquinaria'), inicio: 85 },
    { palabra: 'Pedí cotización.', detalle: 'Una sola solicitud llega a varios proveedores a la vez.', ui: v('ui-solicitud'), fondo: v('rodillos') },
    { palabra: 'Compará y elegí.', detalle: 'Precio, plazo y condiciones de cada propuesta, lado a lado.', ui: v('ui-comparar'), fondo: v('telar') },
    { palabra: 'Seguí tu pedido.', detalle: 'De la orden a la entrega, con cada etapa a la vista.', ui: v('ui-c-pedidos'), fondo: v('camiones'), inicio: 61 },
  ],
  cierre: { tomas: [v('linea-textil'), v('deposito')], lema: 'Encontrá. Cotizá. Comprá.' },
  voz: 'inst/voz/compradores.wav',
  vozTramos: [[0.98, 3.02], [4.48, 6.26], [10.18, 19.93], [20.98, 24.76], [25.67, 27.04], [28.48, 31.34], [33.88, 36.44], [39.28, 42.87], [44.68, 48.05], [50.08, 52.85], [55.18, 61.51]],
};

/* ------------------------------------------------------------ proveedores */
export const PROVEEDORES: Variante = {
  apertura: {
    tomas: [
      { src: v('cintas'), dur: 60 },
      { src: v('telar'), dur: 55 },
      { src: v('maquinaria'), dur: 50 },
      { src: v('film'), dur: 50 },
      { src: v('deposito'), dur: 85 },
    ],
    lineas: ['Fabricás para la industria.', 'Que la industria te encuentre.'],
  },
  problema: [
    { src: v('operario'), texto: 'Clientes que no saben\nque existís.' },
    { src: v('camiones'), texto: 'Pedidos que llegan\npor mil canales.' },
    { src: v('autoelevador3'), texto: 'Cotizaciones que\nse pierden.' },
  ],
  chips: [
    { etiqueta: 'MAIL', texto: 'Consulta sin leer (6)' },
    { etiqueta: 'TEL', texto: 'Llamada perdida (4)' },
    { etiqueta: 'XLS', texto: 'Clientes_2024_v3.xlsx' },
    { etiqueta: 'PDF', texto: 'Cotizacion_v4_final.pdf' },
    { etiqueta: 'COT', texto: '¿Te llegó la cotización?' },
    { etiqueta: 'MAIL', texto: 'RE: RE: ¿Siguen interesados?' },
    { etiqueta: 'TEL', texto: 'Buzón de voz lleno' },
    { etiqueta: 'COT', texto: 'Oportunidad vencida' },
    { etiqueta: 'MAIL', texto: 'Pedido por WhatsApp' },
  ],
  pregunta: ['¿Y si las solicitudes', 'llegaran solas?'],
  pasos: [
    { palabra: 'Recibí solicitudes.', detalle: 'Compradores de toda la industria piden lo que fabricás.', ui: v('ui-p-solicitudes'), fondo: v('tejeduria'), inicio: 70 },
    { palabra: 'Cotizá en minutos.', detalle: 'Precio por producto, plazo y condiciones, en una sola pantalla.', ui: v('ui-cotizar'), fondo: v('rodillos') },
    { palabra: 'Conversá con el cliente.', detalle: 'Cada cotización tiene su chat para cerrar los detalles.', ui: v('ui-p-cotizacion'), fondo: v('granulos'), inicio: 68 },
    { palabra: 'Gestioná tus pedidos.', detalle: 'De confirmado a entregado, y el comprador lo ve al instante.', ui: v('ui-pedidos'), fondo: v('autoelevador2') },
    { palabra: 'Medí tus resultados.', detalle: 'Ventas, conversión y clientes, mes a mes.', ui: v('ui-p-reportes'), fondo: v('linea-textil'), inicio: 84 },
  ],
  cierre: { tomas: [v('tela-produccion'), v('deposito')], lema: 'Recibí. Cotizá. Vendé.' },
  voz: 'inst/voz/proveedores.wav',
  vozTramos: [[0.98, 2.42], [4.48, 6.7], [10.18, 12.67], [13.31, 15.58], [16.88, 19.42], [20.98, 23.96], [25.38, 26.84], [28.48, 31.59], [33.88, 37.61], [39.29, 42.67], [44.68, 47.89], [50.08, 52.71], [54.98, 58.52], [59.13, 61.59]],
};
