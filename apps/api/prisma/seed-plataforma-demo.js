/*
 * Vacía la base y la puebla como si ATAR estuviera funcionando hace unos meses:
 * 50 proveedores (algunos con vendedores, otros atendidos por el dueño), 50
 * compradores, solicitudes en todas las etapas, cotizaciones con comisiones,
 * chats, órdenes de compra, calificaciones, liquidaciones de ATAR, planes de
 * posicionamiento y avisos.
 *
 * Conserva:
 *   - los usuarios de KEEP_EMAILS y las cuentas ADMIN, con sus empresas (sin su
 *     actividad: solicitudes, cotizaciones, chats y avisos se borran);
 *   - el catálogo de rubros, las reglas y la configuración de facturación y
 *     los planes de posicionamiento.
 *
 * Los mails de prueba usan el dominio reservado .test: ningún aviso le llega a
 * una persona real. Contraseña de todas las cuentas de prueba: DEMO_PASSWORD.
 *
 *   node prisma/seed-plataforma-demo.js --confirmar
 */
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');
const { backfillTraceCodes } = require('./backfill-trace-codes');
const { migrateLegacyOperations } = require('./migrate-legacy-operations');

const prisma = new PrismaClient();

const KEEP_EMAILS = ['proveedor11@gmail.com', 'comprador11@gmail.com', 'juanse.5009@gmail.com'];
const DEMO_PASSWORD = 'Demo2026!';
const TODAY = new Date('2026-12-15T15:00:00.000Z');
const PLATFORM_PERCENT = 1;

// ---------------------------------------------------------------- utilidades
let seed = 20261215;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
const pick = (list) => list[Math.floor(rand() * list.length)];
const chance = (p) => rand() < p;
function sample(list, n) {
  const copy = [...list];
  const out = [];
  while (copy.length && out.length < n) out.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
  return out;
}
const id = () => 'cs' + crypto.randomBytes(12).toString('hex');
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const round4 = (n) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const addDays = (date, days) => new Date(date.getTime() + days * 86400000);
const addHours = (date, hours) => new Date(date.getTime() + hours * 3600000);
const daysAgo = (days, hour = int(9, 18)) => {
  const d = addDays(TODAY, -days);
  d.setUTCHours(hour + 3, int(0, 59), int(0, 59), 0);
  return d;
};
const slug = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24);
const fmtInt = (n) => n.toLocaleString('es-AR');
const money = (n) => '$ ' + Math.round(n).toLocaleString('es-AR');

/** CUIT con dígito verificador válido. */
function cuit(prefix) {
  const body = String(int(10000000, 99999999));
  const digits = (prefix + body).split('').map(Number);
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = digits.reduce((acc, d, i) => acc + d * weights[i], 0);
  let check = 11 - (sum % 11);
  if (check === 11) check = 0;
  if (check === 10) return cuit(prefix);
  return `${prefix}-${body}-${check}`;
}

// ------------------------------------------------------------- localidades
const LOCALITIES = require('../src/locations/ar-localities.json');
function locality(name, province) {
  const row = LOCALITIES.find((l) => l[1] === name && l[3] === province);
  if (!row) throw new Error(`Localidad no encontrada: ${name}, ${province}`);
  return { localityId: row[0], city: row[1], province: row[3], latitude: row[4], longitude: row[5] };
}
const PLACES = [
  ['Tandil', 'Buenos Aires'], ['Mar del Plata', 'Buenos Aires'], ['Rosario', 'Santa Fe'], ['Córdoba', 'Córdoba'],
  ['Mendoza', 'Mendoza'], ['Rafaela', 'Santa Fe'], ['Pergamino', 'Buenos Aires'], ['Bahía Blanca', 'Buenos Aires'],
  ['Balcarce', 'Buenos Aires'], ['Chivilcoy', 'Buenos Aires'], ['San Francisco', 'Córdoba'], ['Paraná', 'Entre Ríos'],
  ['Santa Fe', 'Santa Fe'], ['Neuquén', 'Neuquén'], ['Salta', 'Salta'], ['Río Cuarto', 'Córdoba'],
  ['Venado Tuerto', 'Santa Fe'], ['Azul', 'Buenos Aires'], ['Tres Arroyos', 'Buenos Aires'], ['Concordia', 'Entre Ríos'],
  ['Gualeguaychú', 'Entre Ríos'], ['Zárate', 'Buenos Aires'], ['La Plata', 'Buenos Aires'], ['Quilmes', 'Buenos Aires'],
  ['San Rafael', 'Mendoza'], ['Resistencia', 'Chaco'], ['Corrientes', 'Corrientes'], ['Posadas', 'Misiones'],
  ['Rojas', 'Buenos Aires'], ['Trenque Lauquen', 'Buenos Aires'], ['General Pico', 'La Pampa'], ['Bell Ville', 'Córdoba'],
  ['Reconquista', 'Santa Fe'], ['San Juan', 'San Juan'], ['Casilda', 'Santa Fe'], ['Cañada de Gómez', 'Santa Fe'],
  ['Campana', 'Buenos Aires'], ['Escobar', 'Buenos Aires'], ['Chacabuco', 'Buenos Aires'], ['Bragado', 'Buenos Aires'],
].map(([n, p]) => locality(n, p));
// Polos industriales: los proveedores se concentran ahí.
const SUPPLIER_PLACES = PLACES.filter((p) =>
  ['Rosario', 'Córdoba', 'Mar del Plata', 'Tandil', 'Rafaela', 'San Francisco', 'La Plata', 'Quilmes', 'Zárate', 'Campana', 'Escobar', 'Mendoza', 'Paraná', 'Santa Fe', 'Bahía Blanca', 'Pergamino', 'Venado Tuerto', 'Cañada de Gómez', 'Río Cuarto', 'Chivilcoy'].includes(p.city),
);
const STREETS = ['Av. San Martín', 'Av. Colón', 'Belgrano', 'Mitre', 'Sarmiento', 'Av. Rivadavia', 'Moreno', 'Av. Presidente Perón', 'Urquiza', 'Alem', 'Av. Libertad', 'Güemes', 'Brown', '9 de Julio', 'Italia', 'España'];
function address(place, industrial) {
  if (industrial && chance(0.5)) return `${pick(['Parque Industrial', 'Área Industrial', 'Polo Industrial'])} ${place.city}, Lote ${int(2, 60)}`;
  if (chance(0.25)) return `Ruta ${pick(['5', '7', '8', '9', '33', '34', '226', '3', '19', '158'])} km ${int(10, 650)}`;
  return `${pick(STREETS)} ${int(100, 4800)}`;
}

// -------------------------------------------------------------- personas
const FIRST = ['Martín', 'Lucía', 'Diego', 'Carolina', 'Pablo', 'Florencia', 'Javier', 'Valeria', 'Sebastián', 'Romina', 'Gustavo', 'Mariana', 'Hernán', 'Paula', 'Federico', 'Natalia', 'Ignacio', 'Julieta', 'Matías', 'Soledad', 'Alejandro', 'Cecilia', 'Rodrigo', 'Gabriela', 'Nicolás', 'Andrea', 'Facundo', 'Daniela', 'Leandro', 'Verónica', 'Gonzalo', 'Silvina', 'Marcelo', 'Laura', 'Emiliano', 'Agustina', 'Ricardo', 'Mercedes', 'Tomás', 'Belén', 'Esteban', 'Victoria', 'Raúl', 'Claudia', 'Franco', 'Micaela', 'Hugo', 'Eugenia', 'Lisandro', 'Rocío'];
const LAST = ['González', 'Rodríguez', 'Fernández', 'López', 'Martínez', 'Pérez', 'Gómez', 'Sánchez', 'Romero', 'Díaz', 'Álvarez', 'Torres', 'Ruiz', 'Ramírez', 'Flores', 'Acosta', 'Benítez', 'Medina', 'Herrera', 'Suárez', 'Aguirre', 'Giménez', 'Gutiérrez', 'Molina', 'Castro', 'Ortiz', 'Silva', 'Rossi', 'Ferrari', 'Bianchi', 'Morales', 'Domínguez', 'Peralta', 'Sosa', 'Vega', 'Paz', 'Ledesma', 'Cabrera', 'Ríos', 'Navarro', 'Quiroga', 'Ojeda', 'Funes', 'Bustos', 'Correa', 'Godoy', 'Mansilla', 'Villalba', 'Arias', 'Luna'];
const usedEmails = new Set();
function person(companySlug) {
  for (;;) {
    const firstName = pick(FIRST);
    const lastName = pick(LAST);
    const email = `${slug(firstName)}.${slug(lastName)}@${companySlug}.test`;
    if (usedEmails.has(email)) continue;
    usedEmails.add(email);
    return { firstName, lastName, email };
  }
}

// ------------------------------------------------ rubros y productos (catálogo)
// Cada línea: producto como lo escribe un comprador, unidad, rango de cantidad,
// precio neto de referencia (ARS por unidad) y especificaciones.
const PRODUCTS = {
  telas: {
    category: 'Rollos y Telas',
    items: () => {
      const tubular = chance(0.55);
      const width = tubular ? pick([45, 50, 55, 60, 70, 80, 90, 100]) : pick([80, 100, 120, 150, 180, 200, 250]);
      const gsm = pick([55, 60, 65, 70, 80, 90, 100, 110]);
      const laminated = chance(0.3);
      return {
        productName: `tela ${tubular ? 'tubular' : 'plana'} ${width} cm ${gsm} g/m²${laminated ? ' laminada' : ''}`,
        unit: 'metros',
        quantity: pick([1000, 2000, 3000, 5000, 8000, 10000, 15000, 20000, 30000]),
        net: round2((width / 100) * gsm * (laminated ? 0.19 : 0.145) * (0.9 + rand() * 0.25) * 10),
        specifications: [
          tubular ? `Ancho de boca: ${width} cm` : `Ancho: ${width} cm`,
          `Gramaje: ${gsm} g/m²`,
          `Laminado: ${laminated ? 'Sí' : 'No'}`,
          `Color: ${pick(['Blanco', 'Natural', 'Verde', 'Negro', 'Blanco'])}`,
          `Tratamiento UV: ${chance(0.4) ? 'Sí' : 'No'}`,
        ].join('; '),
      };
    },
  },
  bolsas: {
    category: 'Bolsas PP',
    items: () => {
      const size = pick(['50x80', '55x95', '60x90', '40x60', '45x75', '60x100', '65x105']);
      const gsm = pick([55, 70, 90, 120]);
      const use = pick(['papa', 'cebolla', 'semillas', 'alimento balanceado', 'fertilizante', 'harina', 'azúcar', 'maíz']);
      const print = pick(['Sin impresión', '1 color', '2 colores', 'Full print']);
      return {
        productName: `bolsa de rafia ${size} cm ${gsm} g para ${use}`,
        unit: 'unidades',
        quantity: pick([2000, 5000, 10000, 15000, 20000, 30000, 50000]),
        net: round2((gsm / 70) * (print === 'Sin impresión' ? 165 : print === 'Full print' ? 260 : 205) * (0.9 + rand() * 0.25)),
        specifications: [`Medidas: ${size} cm`, `Gramaje: ${gsm} g`, `Impresión: ${print}`, `Microperforado: ${use === 'papa' || use === 'cebolla' ? 'Si' : 'No'}`, `Tipo de cierre: ${pick(['Abierto', 'Costura', 'Valvula'])}`].join('; '),
      };
    },
  },
  bigbags: {
    category: 'Big Bags',
    items: () => {
      const cap = pick(['500 kg', '750 kg', '1000 kg', '1000 kg', '1250 kg', '1500 kg']);
      const top = pick(['Abierta', 'Faldon', 'Carga rapida', 'Valvula']);
      const bottom = pick(['Plano', 'Descarga parcial', 'Descarga total']);
      return {
        productName: `big bag ${cap} 90x90x${pick([100, 110, 120, 150])} ${pick(['4 asas', 'asas cruzadas', '2 asas'])}`,
        unit: 'unidades',
        quantity: pick([50, 100, 200, 300, 500, 800, 1000, 1500]),
        net: round2((parseInt(cap, 10) / 1000) * pick([11500, 12800, 14200, 15900]) * (bottom === 'Plano' ? 1 : 1.12)),
        specifications: [`Capacidad: ${cap}`, `Tipo de boca: ${top}`, `Tipo de fondo: ${bottom}`, `Liner: ${pick(['Sin liner', 'Suelto', 'Pegado'])}`, `Material: ${pick(['Polipropileno virgen', 'Polipropileno virgen', 'Antiestatico'])}`].join('; '),
      };
    },
  },
  films: {
    category: 'Polietileno',
    items: () => {
      const kind = pick(['film stretch 23 micrones 50 cm', 'film stretch 20 micrones 50 cm', 'manga de polietileno 30 cm 100 micrones', 'film agrícola para silo bolsa 9 pies', 'bobina de polietileno 1,20 m 150 micrones', 'film termocontraíble 40 micrones']);
      return {
        productName: kind,
        unit: 'kg',
        quantity: pick([200, 300, 500, 800, 1000, 2000, 3000]),
        net: round2(pick([2900, 3150, 3400, 3700, 3950])),
        specifications: [`Tipo: ${pick(['PEBD', 'PEBDL', 'PEAD'])}`, `Color: ${pick(['Natural', 'Blanco', 'Negro'])}`, `Uso: ${pick(['Packaging', 'Agro', 'Industrial'])}`].join('; '),
      };
    },
  },
  tintas: {
    category: 'Tintas',
    items: () => {
      const color = pick(['negra', 'blanca', 'azul Pantone 286', 'roja Pantone 485', 'verde Pantone 356', 'amarilla Pantone 116']);
      const base = pick(['base agua', 'base solvente']);
      return {
        productName: `tinta flexográfica ${base} ${color}`,
        unit: 'kg',
        quantity: pick([20, 50, 80, 100, 150, 200, 400]),
        net: round2(pick([9800, 11200, 12600, 14300, 15800])),
        specifications: [`Tipo de tinta: Flexografica`, `Base: ${base === 'base agua' ? 'Agua' : 'Solvente'}`, `Sustrato: ${pick(['PP', 'PE', 'Mixto'])}`].join('; '),
      };
    },
  },
  medida: {
    category: 'A medida',
    items: () => {
      const desc = pick([
        'bolsa valvulada laminada con impresión 4 colores para cal',
        'bolsa de rafia con fuelle y asa para leña',
        'cobertor de rafia para camión 8x12 m con ojales',
        'malla raschel para media sombra 80% 4,2 m',
        'bolsón con liner pegado para alimentos',
        'bolsa de arpillera plástica para cebolla con etiqueta',
      ]);
      return {
        productName: desc,
        unit: 'unidades',
        quantity: pick([500, 1000, 2000, 5000, 10000]),
        net: round2(pick([340, 520, 780, 1450, 8600, 15400])),
        specifications: [`Uso del producto: ${pick(['Agro', 'Construccion', 'Logistica', 'Retail'])}`, `Material deseado: ${pick(['PP', 'PE', 'A definir'])}`].join('; '),
      };
    },
  },
};

const SPECIALTIES = {
  telas: {
    categories: ['Rollos y Telas', 'Polipropileno'],
    mainProducts: ['Tela tubular de rafia', 'Tela plana de rafia', 'Tela laminada', 'Hilo de polipropileno'],
    capabilities: ['Telares circulares', 'Laminado una y dos caras', 'Tratamiento UV', 'Corte a medida'],
    prices: () => [
      ['Rollos y Telas', 'Tela tubular 60 cm 70 g/m²', 'metro', int(560, 720)],
      ['Rollos y Telas', 'Tela tubular 90 cm 80 g/m²', 'metro', int(880, 1120)],
      ['Rollos y Telas', 'Tela plana 150 cm 90 g/m²', 'metro', int(1650, 2100)],
    ],
  },
  bolsas: {
    categories: ['Bolsas PP', 'Sacos'],
    mainProducts: ['Bolsas de rafia', 'Bolsas para papa y cebolla', 'Bolsas laminadas', 'Sacos valvulados', 'Bolsas microperforadas'],
    capabilities: ['Impresión flexográfica hasta 4 colores', 'Costura y corte automático', 'Microperforado', 'Laminado'],
    prices: () => [
      ['Bolsas PP', 'Bolsa de rafia 50x80 cm 70 g', 'unidad', int(170, 230)],
      ['Bolsas PP', 'Bolsa de rafia 60x90 cm 90 g impresa', 'unidad', int(240, 320)],
      ['Sacos', 'Saco valvulado 25 kg laminado', 'unidad', int(290, 380)],
    ],
  },
  bigbags: {
    categories: ['Big Bags'],
    mainProducts: ['Big bags FIBC 1000 kg', 'Big bags con descarga', 'Big bags antiestáticos', 'Bolsones con liner'],
    capabilities: ['Confección a medida', 'Liner pegado', 'Certificación de carga 5:1', 'Impresión de logo'],
    prices: () => [
      ['Big Bags', 'Big bag 1000 kg 90x90x120 4 asas', 'unidad', int(11800, 15600)],
      ['Big Bags', 'Big bag 1000 kg con descarga total', 'unidad', int(13900, 17800)],
    ],
  },
  films: {
    categories: ['Polietileno', 'Rollos y Telas'],
    mainProducts: ['Film stretch', 'Mangas de polietileno', 'Film agrícola', 'Bobinas de polietileno'],
    capabilities: ['Extrusión de film', 'Coextrusión 3 capas', 'Impresión en bobina'],
    prices: () => [
      ['Polietileno', 'Film stretch 23 micrones 50 cm', 'kg', int(2850, 3500)],
      ['Polietileno', 'Manga de polietileno 100 micrones', 'kg', int(3200, 3900)],
    ],
  },
  tintas: {
    categories: ['Tintas'],
    mainProducts: ['Tintas flexográficas base agua', 'Tintas base solvente', 'Barnices', 'Colores Pantone a pedido'],
    capabilities: ['Igualación de color Pantone', 'Laboratorio de color', 'Entrega en bidones de 20 kg'],
    prices: () => [
      ['Tintas', 'Tinta flexográfica base agua negra', 'kg', int(9500, 11800)],
      ['Tintas', 'Tinta flexográfica base solvente Pantone', 'kg', int(12800, 16200)],
    ],
  },
  medida: {
    categories: ['A medida', 'Bolsas PP', 'Big Bags'],
    mainProducts: ['Desarrollos a medida', 'Cobertores de rafia', 'Mallas', 'Bolsas especiales'],
    capabilities: ['Diseño y prototipo', 'Confección especial', 'Asesoramiento técnico'],
    prices: () => [['A medida', 'Cobertor de rafia con ojales', 'unidad', int(14500, 22000)]],
  },
};

// ------------------------------------------------------------- proveedores
// [nombre, razón social, especialidades]
const SUPPLIERS = [
  ['Rafias del Sur', 'Rafias del Sur S.A.', ['telas', 'bolsas']],
  ['Tejidos Pampeanos', 'Tejidos Pampeanos S.R.L.', ['telas']],
  ['Polirafia Rosario', 'Polirafia Rosario S.A.', ['telas', 'bolsas']],
  ['Envases Agro Balcarce', 'Envases Agro Balcarce S.R.L.', ['bolsas']],
  ['BigBag Center', 'BigBag Center S.A.', ['bigbags']],
  ['Bolsas del Litoral', 'Bolsas del Litoral S.A.', ['bolsas']],
  ['Plásticos Tandil', 'Plásticos Tandil S.R.L.', ['films', 'bolsas']],
  ['Flexo Color Córdoba', 'Flexo Color Córdoba S.A.', ['tintas']],
  ['Rafitex', 'Rafitex Industrial S.A.', ['telas']],
  ['Fibcon Argentina', 'Fibcon Argentina S.A.', ['bigbags', 'medida']],
  ['Envases Rafaela', 'Envases Rafaela S.R.L.', ['bolsas', 'telas']],
  ['Polietilenos Zárate', 'Polietilenos Zárate S.A.', ['films']],
  ['Tintas Graf', 'Tintas Graf S.R.L.', ['tintas']],
  ['Sacos San Francisco', 'Sacos San Francisco S.A.', ['bolsas']],
  ['Hilados del Centro', 'Hilados del Centro S.A.', ['telas']],
  ['Agroenvases Pergamino', 'Agroenvases Pergamino S.R.L.', ['bolsas', 'bigbags']],
  ['Packaging Mar del Plata', 'Packaging Mar del Plata S.A.', ['bolsas', 'films']],
  ['Bolsones Mendoza', 'Bolsones Mendoza S.R.L.', ['bigbags']],
  ['Rafia Industrial Campana', 'Rafia Industrial Campana S.A.', ['telas', 'medida']],
  ['Extrusora Quilmes', 'Extrusora Quilmes S.A.', ['films']],
  ['Coberturas Agro', 'Coberturas Agro S.R.L.', ['medida', 'telas']],
  ['La Rafiera', 'La Rafiera S.A.', ['telas', 'bolsas']],
  ['Bolsas Venado Tuerto', 'Bolsas Venado Tuerto S.R.L.', ['bolsas']],
  ['Pigmentos Paraná', 'Pigmentos Paraná S.A.', ['tintas']],
  ['FIBC del Plata', 'FIBC del Plata S.A.', ['bigbags']],
  ['Tejeduría Junín', 'Tejeduría Junín S.R.L.', ['telas']],
  ['Envases Bahía', 'Envases Bahía S.A.', ['bolsas', 'films']],
  ['Polibolsas Escobar', 'Polibolsas Escobar S.R.L.', ['bolsas']],
  ['Mallas y Rafias Santa Fe', 'Mallas y Rafias Santa Fe S.A.', ['medida', 'telas']],
  ['Biglift', 'Biglift Argentina S.A.', ['bigbags']],
  ['Plastienvases Río Cuarto', 'Plastienvases Río Cuarto S.R.L.', ['films', 'bolsas']],
  ['Color Flex Rosario', 'Color Flex S.A.', ['tintas']],
  ['Rafia Norte', 'Rafia Norte S.R.L.', ['telas', 'bolsas']],
  ['Sacos Cañada', 'Sacos Cañada S.A.', ['bolsas']],
  ['TecnoBolsas La Plata', 'TecnoBolsas La Plata S.R.L.', ['bolsas', 'medida']],
  ['Industrias Telaplast', 'Industrias Telaplast S.A.', ['telas', 'films']],
  ['Bolsones del Oeste', 'Bolsones del Oeste S.R.L.', ['bigbags', 'bolsas']],
  ['Envases Andinos', 'Envases Andinos S.A.', ['bolsas', 'bigbags']],
  ['Rafipack', 'Rafipack S.R.L.', ['bolsas', 'telas']],
  ['Film Agro Córdoba', 'Film Agro Córdoba S.A.', ['films']],
  ['Tejidos Rafaela', 'Tejidos Rafaela S.R.L.', ['telas']],
  ['Sacos y Bolsas Tandil', 'Sacos y Bolsas Tandil S.A.', ['bolsas']],
  ['Tintas del Puerto', 'Tintas del Puerto S.R.L.', ['tintas']],
  ['Bigsac', 'Bigsac S.A.', ['bigbags', 'medida']],
  ['Rafias Mendocinas', 'Rafias Mendocinas S.R.L.', ['telas', 'bolsas']],
  ['Plásticos Paraná', 'Plásticos Paraná S.A.', ['films', 'bolsas']],
  ['Ensacados Pampa', 'Ensacados Pampa S.R.L.', ['bolsas', 'bigbags']],
  ['Telas Técnicas Zárate', 'Telas Técnicas Zárate S.A.', ['telas', 'medida']],
  ['Envases Cooperativos', 'Envases Cooperativos Ltda.', ['bolsas']],
  ['Polirafia Bahía', 'Polirafia Bahía S.R.L.', ['telas', 'bolsas']],
];

// ------------------------------------------------------------- compradores
// [nombre, razón social, prefijo CUIT, rubro de lo que compra]
const BUYERS = [
  ['Cooperativa Agrícola Tres Arroyos', 'Cooperativa Agrícola Ganadera de Tres Arroyos Ltda.', '30', ['bolsas', 'bigbags', 'films']],
  ['Acopio Don Pedro', 'Acopio Don Pedro S.A.', '30', ['bigbags', 'films']],
  ['Molino Harinero San José', 'Molino Harinero San José S.A.', '30', ['bolsas', 'tintas']],
  ['Semillera Pergamino', 'Semillera Pergamino S.R.L.', '30', ['bolsas', 'bigbags']],
  ['Papas del Sudeste', 'Papas del Sudeste S.A.', '30', ['bolsas']],
  ['Agroinsumos Rafaela', 'Agroinsumos Rafaela S.R.L.', '30', ['bolsas', 'bigbags']],
  ['Fertilizantes del Centro', 'Fertilizantes del Centro S.A.', '30', ['bigbags', 'bolsas']],
  ['Cebollas del Valle', 'Cebollas del Valle S.R.L.', '30', ['bolsas']],
  ['Alimentos Balanceados La Pampa', 'Alimentos Balanceados La Pampa S.A.', '30', ['bolsas', 'tintas']],
  ['Establecimiento La Esperanza', 'Establecimiento La Esperanza S.A.', '30', ['films', 'bigbags']],
  ['Juan Carlos Pereyra', 'Pereyra Juan Carlos', '20', ['bolsas']],
  ['Cooperativa de Productores Rojas', 'Cooperativa de Productores de Rojas Ltda.', '30', ['bolsas', 'films']],
  ['Cementos del Norte', 'Cementos del Norte S.A.', '30', ['medida', 'bolsas']],
  ['Cal Olavarría', 'Cal Olavarría S.A.', '30', ['medida', 'bolsas']],
  ['Granos Bahía', 'Granos Bahía S.A.', '30', ['bigbags', 'films']],
  ['Azucarera del Litoral', 'Azucarera del Litoral S.A.', '30', ['bolsas', 'bigbags']],
  ['Frigorífico Las Heras', 'Frigorífico Las Heras S.A.', '30', ['films']],
  ['Vivero Los Álamos', 'Vivero Los Álamos S.R.L.', '30', ['medida', 'telas']],
  ['Hortícola Mar y Sierras', 'Hortícola Mar y Sierras S.R.L.', '30', ['bolsas', 'telas']],
  ['Bodega Altos del Sur', 'Bodega Altos del Sur S.A.', '30', ['films', 'medida']],
  ['María Laura Benítez', 'Benítez María Laura', '27', ['bolsas']],
  ['Lácteos Santa Rosa', 'Lácteos Santa Rosa S.A.', '30', ['films', 'bolsas']],
  ['Yerbatera Misiones', 'Yerbatera Misiones S.A.', '30', ['bolsas', 'bigbags']],
  ['Arrocera Concordia', 'Arrocera Concordia S.R.L.', '30', ['bolsas', 'bigbags']],
  ['Maní del Sur Cordobés', 'Maní del Sur Cordobés S.A.', '30', ['bigbags', 'bolsas']],
  ['Algodonera Chaqueña', 'Algodonera Chaqueña S.A.', '30', ['telas', 'bigbags']],
  ['Minera Cerro Negro', 'Minera Cerro Negro S.A.', '30', ['bigbags', 'medida']],
  ['Constructora Andina', 'Constructora Andina S.A.', '30', ['medida', 'telas']],
  ['Agro Servicios Junín', 'Agro Servicios Junín S.R.L.', '30', ['bolsas', 'films']],
  ['Feedlot Los Tilos', 'Feedlot Los Tilos S.A.', '30', ['films', 'bigbags']],
  ['Cooperativa Tambera Rafaela', 'Cooperativa Tambera Rafaela Ltda.', '30', ['films', 'bolsas']],
  ['Distribuidora Agropecuaria Azul', 'Distribuidora Agropecuaria Azul S.R.L.', '30', ['bolsas', 'bigbags', 'films']],
  ['Ricardo Ferreyra', 'Ferreyra Ricardo Alberto', '20', ['films']],
  ['Semillas Venado Tuerto', 'Semillas Venado Tuerto S.A.', '30', ['bolsas']],
  ['Harinera Chacabuco', 'Harinera Chacabuco S.A.', '30', ['bolsas', 'tintas']],
  ['Agroquímicos del Plata', 'Agroquímicos del Plata S.A.', '30', ['bigbags', 'medida']],
  ['Planta de Silos Bragado', 'Planta de Silos Bragado S.R.L.', '30', ['films', 'bigbags']],
  ['Citrícola Concordia', 'Citrícola Concordia S.A.', '30', ['bolsas', 'films']],
  ['Legumbres Salteñas', 'Legumbres Salteñas S.A.', '30', ['bolsas', 'bigbags']],
  ['Frutas del Alto Valle', 'Frutas del Alto Valle S.A.', '30', ['films', 'medida']],
  ['Carbón Vegetal Reconquista', 'Carbón Vegetal Reconquista S.R.L.', '30', ['bolsas', 'medida']],
  ['Leña y Carbón Trenque Lauquen', 'Leña y Carbón Trenque Lauquen S.R.L.', '30', ['bolsas']],
  ['Envasadora Santa Fe', 'Envasadora Santa Fe S.A.', '30', ['bolsas', 'tintas', 'films']],
  ['Agrocomercial Bell Ville', 'Agrocomercial Bell Ville S.A.', '30', ['bolsas', 'bigbags']],
  ['Ganadera San Juan', 'Ganadera San Juan S.R.L.', '30', ['films']],
  ['Productora Hortícola Escobar', 'Productora Hortícola Escobar S.R.L.', '30', ['bolsas', 'telas']],
  ['Acopiadora Casilda', 'Acopiadora Casilda S.A.', '30', ['bigbags', 'films']],
  ['Silvina Ojeda', 'Ojeda Silvina Andrea', '27', ['bolsas', 'telas']],
  ['Molinos Río Cuarto', 'Molinos Río Cuarto S.A.', '30', ['bolsas', 'tintas']],
  ['Cooperativa Agropecuaria General Pico', 'Cooperativa Agropecuaria de General Pico Ltda.', '30', ['bolsas', 'bigbags', 'films']],
];

const PAYMENT_TERMS = ['Contado anticipado', '50% anticipo y 50% contra entrega', 'Transferencia a 30 días', 'E-cheq a 30 y 60 días', 'Cheque a 30 días', 'Contado contra entrega'];
const TECH_COMMENTS = [
  'Material virgen, apto contacto con alimentos.',
  'Incluye tratamiento UV. Tolerancia de medidas ±1 cm.',
  'Se entrega paletizado y film streteado.',
  'Precio sujeto a confirmación de stock de materia prima.',
  'Podemos mejorar el plazo si confirman esta semana.',
  'Flete a cargo del comprador. Retiro por planta sin cargo.',
  'Flete incluido hasta 300 km.',
  null,
  null,
];
const ABOUT = [
  (n, y) => `${n} fabrica envases y telas de polipropileno desde ${y}. Atendemos productores agropecuarios, acopios e industrias de todo el país.`,
  (n, y) => `Empresa familiar fundada en ${y}. En ${n} producimos con materia prima virgen y control de calidad en cada lote.`,
  (n) => `${n} es proveedor de soluciones de embalaje industrial: stock permanente, desarrollo a medida y entregas a todo el país.`,
  (n, y) => `Desde ${y} acompañamos al agro con envases confiables. Planta propia, laboratorio de calidad y logística propia en la región.`,
];

// -------------------------------------------------------------- borrar
async function wipe() {
  const keepUsers = await prisma.user.findMany({
    where: { OR: [{ email: { in: KEEP_EMAILS } }, { memberships: { some: { role: 'ADMIN' } } }] },
    select: { id: true, email: true, memberships: { select: { companyId: true } } },
  });
  const missing = KEEP_EMAILS.filter((e) => !keepUsers.some((u) => u.email === e));
  if (missing.length) throw new Error(`No están los usuarios a conservar: ${missing.join(', ')}`);
  const keepUserIds = keepUsers.map((u) => u.id);
  const keepCompanyIds = [...new Set(keepUsers.flatMap((u) => u.memberships.map((m) => m.companyId)))];
  console.log('Conservo', keepUsers.map((u) => u.email).join(', '));

  const steps = [
    ['billingPayment', {}], ['billingAdjustment', {}], ['billingCharge', {}], ['billingCommission', {}],
    ['billingSettlement', {}], ['billingPeriod', {}], ['billingWebhookEvent', {}], ['billingAuditLog', {}],
    ['positioningSubscription', {}], ['sellerCommission', {}], ['supplierRating', {}], ['customerNote', {}],
    ['notification', {}], ['conversationMessage', {}], ['conversation', {}], ['buyerCredit', {}],
    ['operationDocument', {}], ['followUpLog', {}], ['traceCounter', {}], ['purchaseOrder', {}],
    ['requestEvent', {}], ['quoteItem', {}], ['quoteRevision', {}],
  ];
  for (const [model, where] of steps) await prisma[model].deleteMany({ where });
  await prisma.request.updateMany({ data: { awardedQuoteId: null } });
  for (const model of ['quote', 'requestItem', 'requestAssignment', 'requestTargetSupplier', 'request', 'representationRequest', 'sellerInvitation', 'passwordResetToken']) {
    await prisma[model].deleteMany({});
  }
  await prisma.pushEndpoint.deleteMany({ where: { userId: { notIn: keepUserIds } } });
  await prisma.supplierReferencePrice.deleteMany({ where: { companyId: { notIn: keepCompanyIds } } });
  await prisma.membership.deleteMany({ where: { OR: [{ userId: { notIn: keepUserIds } }, { companyId: { notIn: keepCompanyIds } }] } });
  await prisma.user.deleteMany({ where: { id: { notIn: keepUserIds } } });
  await prisma.supplierProfile.deleteMany({ where: { companyId: { notIn: keepCompanyIds } } });
  await prisma.company.deleteMany({ where: { id: { notIn: keepCompanyIds } } });
  // Regla demo duplicada (la vigente es la de la configuración).
  const settings = await prisma.billingSettings.findUnique({ where: { id: 'default' } });
  await prisma.billingRule.deleteMany({ where: { id: { not: settings?.defaultRuleId ?? '' }, label: { contains: 'demo' } } });
}

// --------------------------------------------------------------- poblar
async function populate() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const settings = await prisma.billingSettings.findUnique({ where: { id: 'default' } });
  const rule = await prisma.billingRule.findUnique({ where: { id: settings.defaultRuleId } });
  const plans = await prisma.positioningPlan.findMany();
  const admin = await prisma.user.findFirst({ where: { memberships: { some: { role: 'ADMIN' } } } });

  const rows = {
    company: [], user: [], membership: [], supplierProfile: [], supplierReferencePrice: [],
    request: [], requestItem: [], requestTargetSupplier: [], requestAssignment: [], quote: [], quoteItem: [],
    quoteRevision: [], requestEvent: [], purchaseOrder: [], conversation: [], conversationMessage: [],
    notification: [], supplierRating: [], customerNote: [], sellerCommission: [], billingCommission: [],
    positioningSubscription: [], billingPeriod: [], billingSettlement: [], billingCharge: [], billingPayment: [],
    sellerInvitation: [], representationRequest: [], billingAuditLog: [],
  };
  const notify = (userId, companyId, type, title, detail, href, createdAt, metadata) =>
    rows.notification.push({
      id: id(), userId, companyId, type, title, detail, href, metadata: metadata ?? undefined,
      readAt: createdAt < daysAgo(3) || chance(0.4) ? addHours(createdAt, int(1, 30)) : null,
      emailStatus: 'SENT', emailSentAt: addHours(createdAt, 0.01), createdAt, updatedAt: createdAt,
    });

  // ---- Proveedores
  const suppliers = SUPPLIERS.map(([name, legalName, specialties], index) => {
    const place = SUPPLIER_PLACES[index % SUPPLIER_PLACES.length];
    const companySlug = slug(name);
    const createdAt = daysAgo(int(120, 200));
    const company = {
      id: id(), name, legalName, taxId: cuit('30'), taxCondition: 'Responsable Inscripto',
      address: address(place, true), type: 'SUPPLIER', country: 'AR', ...place, createdAt, updatedAt: createdAt,
    };
    rows.company.push(company);
    const owner = { id: id(), ...person(companySlug), passwordHash, status: 'ACTIVE', createdAt, updatedAt: createdAt };
    rows.user.push(owner);
    rows.membership.push({ id: id(), userId: owner.id, companyId: company.id, role: 'SUPPLIER', isPrimary: true, createdAt });
    // 20 de 50 tienen vendedores; el resto los atiende el dueño.
    const sellerCount = index % 5 < 2 ? int(1, 3) : 0;
    const sellers = [];
    for (let s = 0; s < sellerCount; s += 1) {
      const joined = addDays(createdAt, int(2, 40));
      const invited = s === sellerCount - 1 && index % 10 === 0; // alguno con la invitación pendiente
      const seller = { id: id(), ...person(companySlug), passwordHash, status: invited ? 'INVITED' : 'ACTIVE', createdAt: joined, updatedAt: joined };
      rows.user.push(seller);
      rows.membership.push({ id: id(), userId: seller.id, companyId: company.id, role: 'SELLER', isPrimary: true, createdAt: joined });
      rows.sellerInvitation.push({
        id: id(), userId: seller.id, companyId: company.id, tokenHash: crypto.randomBytes(32).toString('hex'),
        expiresAt: invited ? addDays(TODAY, 5) : addDays(joined, 7), acceptedAt: invited ? null : addHours(joined, int(2, 40)),
        createdByUserId: owner.id, createdAt: invited ? daysAgo(2) : joined,
      });
      if (!invited) sellers.push(seller);
    }
    const spec = specialties.map((key) => SPECIALTIES[key]);
    const foundedYear = int(1968, 2019);
    rows.supplierProfile.push({
      id: id(), companyId: company.id,
      supplierRole: pick(['MANUFACTURER', 'MANUFACTURER', 'MANUFACTURER', 'DISTRIBUTOR', 'INTEGRATOR', 'REPRESENTATIVE']),
      leadTimeDays: pick([5, 7, 10, 10, 15, 20, 25, 30]),
      minimumOrder: pick([null, 500, 1000, 2000, 5000]),
      logisticsSummary: pick(['Flota propia en la región y envíos a todo el país por transporte.', 'Entrega en planta del cliente hasta 300 km. Más lejos, por expreso.', 'Retiro por planta o envío por transporte a cargo del cliente.', 'Despachos diarios a Buenos Aires, Córdoba y Santa Fe.']),
      financingSummary: pick(['Cuenta corriente a 30 días para clientes habituales.', 'Aceptamos e-cheq a 30/60 días.', 'Contado con 5% de descuento.', null]),
      isVerified: chance(0.6), about: pick(ABOUT)(name, foundedYear), foundedYear,
      employeeRange: pick(['1 - 10', '11 - 50', '11 - 50', '51 - 200', '51 - 200', '201 - 500']),
      certifications: chance(0.35) ? sample(['ISO 9001', 'ISO 14001', 'BPM', 'Certificación INTI de carga'], int(1, 2)) : [],
      mainProducts: [...new Set(spec.flatMap((s) => sample(s.mainProducts, 3)))],
      capabilities: [...new Set(spec.flatMap((s) => sample(s.capabilities, 2)))],
      categories: [...new Set(spec.flatMap((s) => s.categories))],
      createdAt, updatedAt: createdAt,
    });
    for (const [category, productName, unit, unitPrice] of spec.flatMap((s) => s.prices())) {
      if (chance(0.15)) continue; // no todos cargaron todos los precios
      rows.supplierReferencePrice.push({ id: id(), companyId: company.id, category, productName, unitPrice, currency: 'ARS', unit, minQuantity: pick([null, 500, 1000, 100]), notes: chance(0.3) ? 'Precio + IVA, puesto en planta.' : null, createdAt, updatedAt: createdAt });
    }
    return { company, owner, sellers, specialties, priceFactor: 0.88 + rand() * 0.28, sellerPercent: pick([0.5, 1, 1]) };
  });

  // ---- Compradores
  const buyers = BUYERS.map(([name, legalName, prefix, buys], index) => {
    const place = PLACES[(index * 7) % PLACES.length];
    const companySlug = slug(name);
    const createdAt = daysAgo(int(100, 190));
    const company = {
      id: id(), name, legalName, taxId: cuit(prefix), taxCondition: prefix === '30' ? 'Responsable Inscripto' : pick(['Monotributo', 'Responsable Inscripto']),
      address: address(place, false), type: 'BUYER', country: 'AR', ...place, createdAt, updatedAt: createdAt,
    };
    rows.company.push(company);
    const users = [];
    for (let u = 0; u < (chance(0.3) ? 2 : 1); u += 1) {
      const user = { id: id(), ...person(companySlug), passwordHash, status: 'ACTIVE', createdAt, updatedAt: createdAt };
      rows.user.push(user);
      rows.membership.push({ id: id(), userId: user.id, companyId: company.id, role: 'BUYER', isPrimary: true, createdAt });
      users.push(user);
    }
    return { company, users, buys };
  });

  // ---- Planes de posicionamiento (10 proveedores)
  const planByCode = Object.fromEntries(plans.map((p) => [p.code, p]));
  const subscriptions = [];
  sample(suppliers, 10).forEach((supplier, i) => {
    const plan = planByCode[i < 2 ? 'LIDER' : i < 5 ? 'DESTACADO' : 'VISIBLE'];
    if (!plan) return;
    const startedAt = daysAgo(int(20, 95));
    const cancelled = i === 9;
    const sub = {
      id: id(), companyId: supplier.company.id, planId: plan.id, status: cancelled ? 'CANCELLED' : 'ACTIVE',
      priceMonthly: plan.priceMonthly, currency: plan.currency, startedAt, cancelledAt: cancelled ? daysAgo(8) : null,
      createdByUserId: supplier.owner.id, cancelledByUserId: cancelled ? supplier.owner.id : null, createdAt: startedAt, updatedAt: startedAt,
    };
    rows.positioningSubscription.push(sub);
    subscriptions.push({ sub, plan, supplier });
  });

  // ---- Solicitudes
  const bySpecialty = (key) => suppliers.filter((s) => s.specialties.includes(key));
  const STATUS_PLAN = [
    ...Array(34).fill('PUBLISHED'), ...Array(14).fill('REVIEWING'), ...Array(8).fill('AWARDED'), ...Array(4).fill('NEGOTIATING'),
    ...Array(24).fill('ORDER_ISSUED'), ...Array(58).fill('COMPLETED'), ...Array(8).fill('CANCELLED'),
  ];
  const completed = [];
  let reqSeq = 0;
  for (const status of STATUS_PLAN) {
    reqSeq += 1;
    const buyer = pick(buyers);
    const buyerUser = pick(buyer.users);
    const key = pick(buyer.buys);
    const lineCount = key === 'telas' || key === 'bolsas' ? pick([1, 1, 2, 2, 3]) : pick([1, 1, 2]);
    const lines = Array.from({ length: lineCount }, () => PRODUCTS[key].items());
    const category = PRODUCTS[key].category;
    const age =
      status === 'PUBLISHED' ? int(0, 9) : status === 'REVIEWING' ? int(4, 16) : status === 'AWARDED' || status === 'NEGOTIATING' ? int(6, 20)
        : status === 'ORDER_ISSUED' ? int(10, 40) : status === 'COMPLETED' ? int(25, 105) : int(5, 80);
    const createdAt = daysAgo(age);
    const relevant = bySpecialty(key);
    const isPrivate = chance(0.6);
    const targets = isPrivate ? sample(relevant, Math.min(relevant.length, int(2, 5))) : [];
    const title = lineCount === 1 ? `${lines[0].productName[0].toUpperCase()}${lines[0].productName.slice(1)}` : `${lines[0].productName[0].toUpperCase()}${lines[0].productName.slice(1)} y ${lineCount - 1} producto${lineCount > 2 ? 's' : ''} más`;
    const dueDate = addDays(createdAt, pick([15, 20, 30, 45]));
    const request = {
      id: id(), buyerCompanyId: buyer.company.id, title, productName: lineCount === 1 ? lines[0].productName : null,
      description: `Pedido de ${buyer.company.name}: ${lines.map((l) => `${fmtInt(l.quantity)} ${l.unit} de ${l.productName}`).join('; ')}. ${pick(['Necesitamos precio, plazo y condiciones de pago.', 'Es para la campaña, nos urge el plazo.', 'Compra habitual, buscamos mejorar precio.', 'Primera compra, queremos conocer proveedores.'])}`,
      category, quantityRequested: lineCount === 1 ? lines[0].quantity : null, status, privateRequest: isPrivate,
      dueDate, deliveryMode: pick(['asap', 'exact', 'range']), deliveryAddress: buyer.company.address,
      deliveryCity: buyer.company.city, deliveryProvince: buyer.company.province,
      deliveryContactName: `${buyerUser.firstName} ${buyerUser.lastName}`, deliveryPhone: `${pick(['0249', '0223', '0341', '0351', '0261', '0291', '0343', '0342'])} 15-${int(400, 699)}-${int(1000, 9999)}`,
      deliverySchedule: pick(['Lunes a viernes de 8 a 16', 'Lunes a sábado de 7 a 13', 'Coordinar por chat']),
      deliveryNotes: chance(0.3) ? pick(['Entrada por portón lateral.', 'Avisar 24 h antes de la entrega.', 'Descarga con autoelevador en planta.']) : null,
      preferredSupplierName: null, createdAt, updatedAt: createdAt, _lines: lines, _buyer: buyer, _buyerUser: buyerUser,
    };
    rows.request.push(request);
    const items = lines.map((line, position) => {
      const item = { id: id(), requestId: request.id, position, productName: line.productName, category, quantity: line.quantity, unit: line.unit, specifications: line.specifications, referenceUnitPrice: null, createdAt, updatedAt: createdAt, _net: line.net };
      rows.requestItem.push(item);
      return item;
    });
    rows.requestEvent.push({ id: id(), requestId: request.id, type: 'REQUEST_CREATED', title: 'Solicitud creada', detail: `${buyer.company.name} publicó la solicitud.`, actorRole: 'BUYER', actorCompanyName: buyer.company.name, createdAt });
    for (const target of targets) {
      rows.requestTargetSupplier.push({ id: id(), requestId: request.id, supplierCompanyId: target.company.id, createdAt });
      notify(target.owner.id, target.company.id, 'REQUEST_RECEIVED', 'Nueva solicitud de cotizacion', `${buyer.company.name} te envio la solicitud "${title}".`, `/dashboard/proveedor/solicitudes/${request.id}`, addHours(createdAt, 0.02), { requestId: request.id });
    }

    // Quiénes cotizan
    const pool = targets.length ? targets : sample(relevant, Math.min(relevant.length, int(3, 6)));
    const quoteCount =
      status === 'PUBLISHED' ? (age < 2 ? int(0, 1) : int(0, Math.min(3, pool.length))) : status === 'CANCELLED' ? int(0, 2) : Math.max(1, Math.min(pool.length, int(2, 4)));
    const quoting = pool.slice(0, quoteCount);
    const quotes = [];
    for (const [qi, supplier] of quoting.entries()) {
      const quotedAt = addHours(createdAt, int(3, Math.max(4, Math.min(age * 24 - 1, 96))));
      const seller = supplier.sellers.length ? pick(supplier.sellers) : null;
      const sellerPercent = seller ? supplier.sellerPercent : 0;
      const factor = 1 + (PLATFORM_PERCENT + sellerPercent) / 100;
      let net = 0;
      const qItems = items.map((item, idx) => {
        const unavailable = items.length > 1 && idx === items.length - 1 && chance(0.12);
        const netUnit = unavailable ? null : round2(item._net * supplier.priceFactor * (0.92 + rand() * 0.16));
        if (netUnit) net += netUnit * item.quantity;
        return { id: id(), requestItemId: item.id, availability: unavailable ? 'UNAVAILABLE' : 'QUOTED', netUnitPrice: netUnit, unitPrice: netUnit ? round4(netUnit * factor) : null, note: unavailable ? 'Este producto no lo fabricamos.' : null, createdAt: quotedAt, updatedAt: quotedAt };
      });
      const netAmount = round2(net);
      const platformFeeAmount = round2((netAmount * PLATFORM_PERCENT) / 100);
      const sellerFeeAmount = round2((netAmount * sellerPercent) / 100);
      const quote = {
        id: id(), requestId: request.id, supplierCompanyId: supplier.company.id, amount: round2(netAmount + platformFeeAmount + sellerFeeAmount), currency: 'ARS',
        leadTimeDays: pick([5, 7, 10, 12, 15, 20, 25, 30]), paymentTerms: pick(PAYMENT_TERMS), validUntil: addDays(quotedAt, pick([7, 10, 15, 30])),
        minimumOrder: chance(0.2) ? pick([1000, 2000, 5000]) : null, technicalComment: pick(TECH_COMMENTS), status: 'SUBMITTED',
        netAmount, platformFeePercent: PLATFORM_PERCENT, sellerFeePercent: sellerPercent, platformFeeAmount, sellerFeeAmount, sellerUserId: seller?.id ?? null,
        createdAt: quotedAt, updatedAt: quotedAt, _supplier: supplier, _seller: seller, _items: qItems,
      };
      qItems.forEach((qItem) => rows.quoteItem.push({ ...qItem, quoteId: quote.id }));
      rows.quote.push(quote);
      rows.quoteRevision.push({ id: id(), quoteId: quote.id, version: 1, amount: quote.amount, currency: 'ARS', leadTimeDays: quote.leadTimeDays, paymentTerms: quote.paymentTerms, technicalComment: quote.technicalComment, createdAt: quotedAt });
      if (status !== 'PUBLISHED' && chance(0.2)) {
        // Negociación: segunda versión con mejor precio.
        const revisedAt = addHours(quotedAt, int(20, 60));
        const ratio = 0.95;
        quote.amount = round2(quote.amount * ratio); quote.netAmount = round2(quote.netAmount * ratio);
        quote.platformFeeAmount = round2(quote.platformFeeAmount * ratio); quote.sellerFeeAmount = round2(quote.sellerFeeAmount * ratio);
        qItems.forEach((qItem) => {
          if (qItem.netUnitPrice) { qItem.netUnitPrice = round2(qItem.netUnitPrice * ratio); qItem.unitPrice = round4(qItem.netUnitPrice * factor); }
        });
        rows.quoteItem.filter((r) => r.quoteId === quote.id).forEach((r, k) => Object.assign(r, { netUnitPrice: qItems[k].netUnitPrice, unitPrice: qItems[k].unitPrice }));
        quote.updatedAt = revisedAt;
        rows.quoteRevision.push({ id: id(), quoteId: quote.id, version: 2, amount: quote.amount, currency: 'ARS', leadTimeDays: quote.leadTimeDays, paymentTerms: quote.paymentTerms, technicalComment: 'Mejoramos el precio un 5% por volumen.', createdAt: revisedAt });
        rows.requestEvent.push({ id: id(), requestId: request.id, type: 'QUOTE_UPDATED', title: 'Cotizacion actualizada', detail: `${supplier.company.name} mejoró su propuesta.`, actorRole: seller ? 'SELLER' : 'SUPPLIER', actorCompanyName: supplier.company.name, createdAt: revisedAt });
      }
      rows.requestEvent.push({ id: id(), requestId: request.id, type: 'QUOTE_SUBMITTED', title: 'Cotizacion recibida', detail: `${supplier.company.name} envió su cotización.`, actorRole: seller ? 'SELLER' : 'SUPPLIER', actorCompanyName: supplier.company.name, createdAt: quotedAt });
      for (const user of buyer.users) {
        notify(user.id, buyer.company.id, 'QUOTE_SUBMITTED', 'Nueva cotizacion recibida', `${supplier.company.name} envio una propuesta para ${title}.`, `/dashboard/comprador/cotizaciones/${quote.id}`, addHours(quotedAt, 0.02), { requestId: request.id, quoteId: quote.id });
      }
      quotes.push(quote);
      void qi;
    }

    // Asignaciones en la bandeja de cada proveedor
    const winner = ['AWARDED', 'NEGOTIATING', 'ORDER_ISSUED', 'COMPLETED'].includes(status) && quotes.length
      ? [...quotes].sort((a, b) => a.amount - b.amount)[chance(0.75) ? 0 : Math.min(1, quotes.length - 1)]
      : null;
    for (const supplier of new Set([...targets, ...quoting])) {
      const quote = quotes.find((q) => q.supplierCompanyId === supplier.company.id);
      const seller = quote?._seller ?? (supplier.sellers.length ? pick(supplier.sellers) : null);
      const assignStatus = winner ? (winner.supplierCompanyId === supplier.company.id ? 'WON' : 'LOST')
        : status === 'CANCELLED' ? 'LOST' : quote ? (status === 'REVIEWING' && chance(0.3) ? 'NEGOTIATING' : 'QUOTED') : seller ? (chance(0.5) ? 'ASSIGNED' : 'IN_RESPONSE') : 'NEW';
      rows.requestAssignment.push({
        id: id(), requestId: request.id, supplierCompanyId: supplier.company.id, sellerUserId: seller?.id ?? null, status: assignStatus,
        assignedAt: seller ? addHours(createdAt, 1) : null, assignedByUserId: seller ? supplier.owner.id : null,
        notes: chance(0.15) ? pick(['Cliente nuevo, priorizar.', 'Pide siempre plazo corto.', 'Revisar stock de materia prima.']) : null,
        lastSellerViewAt: seller ? addHours(createdAt, int(1, 20)) : null, createdAt, updatedAt: createdAt,
      });
    }

    // Chats por cotización
    for (const quote of quotes) {
      const supplier = quote._supplier;
      const supplierUser = quote._seller ?? supplier.owner;
      const supplierRole = quote._seller ? 'SELLER' : 'SUPPLIER';
      const conversation = { id: id(), requestId: request.id, quoteId: quote.id, contextType: 'QUOTE', contextTitle: title, buyerCompanyId: buyer.company.id, supplierCompanyId: supplier.company.id, createdAt: quote.createdAt, updatedAt: quote.createdAt, lastMessageAt: null };
      const script = [
        ['S', `Hola ${buyerUser.firstName}, te envié la cotización de ${title.toLowerCase()}. ${quote.leadTimeDays} días de entrega, ${quote.paymentTerms.toLowerCase()}.`],
        ['B', pick(['Gracias. ¿El flete está incluido?', '¿Pueden mejorar el plazo?', 'Buenísimo, ¿tienen stock para entregar en dos tandas?', '¿Me mandás una muestra antes de confirmar?'])],
        ['S', pick(['El flete lo cotizamos aparte según destino; a tu zona sale aprox. 4% del pedido.', 'Si confirmás esta semana, te lo dejamos en 7 días.', 'Sí, podemos hacer dos entregas sin costo extra.', 'Te mando muestra por expreso, te llega en 48 h.'])],
      ];
      if (quote === winner) script.push(['B', 'Perfecto, avanzamos con ustedes. Les emito la orden de compra.'], ['S', '¡Gracias! Apenas llegue la OC la confirmamos y arrancamos.']);
      else if (chance(0.3)) script.push(['B', pick(['Lo analizo con el equipo y te confirmo.', 'Estamos comparando propuestas, te aviso.'])]);
      const messages = script.slice(0, quote === winner ? script.length : int(1, script.length));
      let at = addHours(quote.createdAt, 0.05);
      const fresh = age < 4;
      messages.forEach(([who, body], k) => {
        at = addHours(at, int(1, 20));
        if (at > TODAY) at = addHours(TODAY, -int(1, 10));
        const fromBuyer = who === 'B';
        const last = k === messages.length - 1;
        rows.conversationMessage.push({
          id: id(), conversationId: conversation.id, senderUserId: fromBuyer ? buyerUser.id : supplierUser.id, senderRole: fromBuyer ? 'BUYER' : supplierRole,
          senderCompanyName: fromBuyer ? buyer.company.name : supplier.company.name, body, emailNotificationQueuedAt: at,
          buyerReadAt: fromBuyer || !(fresh && last) ? addHours(at, fromBuyer ? 0 : 2) : null,
          supplierReadAt: !fromBuyer || !(fresh && last) ? addHours(at, fromBuyer ? 2 : 0) : null,
          createdAt: at,
        });
        conversation.lastMessageAt = at;
      });
      conversation.updatedAt = conversation.lastMessageAt ?? conversation.updatedAt;
      rows.conversation.push(conversation);
    }

    // Etapas posteriores
    if (winner) {
      const awardedAt = addDays(winner.createdAt, int(1, 4));
      request._awardedQuoteId = winner.id;
      winner.status = 'AWARDED';
      quotes.filter((q) => q !== winner).forEach((q) => (q.status = 'REJECTED'));
      rows.requestEvent.push({ id: id(), requestId: request.id, type: 'REQUEST_AWARDED', title: 'Compra asignada', detail: `Se asignó la compra a ${winner._supplier.company.name}.`, actorRole: 'BUYER', actorCompanyName: buyer.company.name, createdAt: awardedAt });
      const winnerUser = winner._seller ?? winner._supplier.owner;
      notify(winnerUser.id, winner._supplier.company.id, 'QUOTE_AWARDED', 'Ganaste la cotizacion', `${buyer.company.name} eligió tu propuesta para ${title}. Falta que el comprador emita la orden de compra: te avisamos apenas llegue.`, `/dashboard/proveedor/cotizaciones/${winner.id}`, awardedAt, { requestId: request.id, quoteId: winner.id });
      for (const lost of quotes.filter((q) => q !== winner)) {
        notify((lost._seller ?? lost._supplier.owner).id, lost._supplier.company.id, 'QUOTE_REJECTED', 'Cotizacion no seleccionada', `${buyer.company.name} eligió otra propuesta para ${title}.`, `/dashboard/proveedor/cotizaciones/${lost.id}`, awardedAt, { requestId: request.id, quoteId: lost.id });
      }
      if (status === 'NEGOTIATING') {
        rows.requestEvent.push({ id: id(), requestId: request.id, type: 'NEGOTIATION_STARTED', title: 'Negociacion iniciada', detail: 'Ajustando condiciones finales con el proveedor.', actorRole: 'BUYER', actorCompanyName: buyer.company.name, createdAt: addHours(awardedAt, 5) });
      }
      if (status === 'ORDER_ISSUED' || status === 'COMPLETED') {
        const issuedAt = addHours(awardedAt, int(2, 30));
        const steps = ['ISSUED', 'CONFIRMED', 'IN_PRODUCTION', 'DISPATCHED', 'DELIVERED'];
        const reached = status === 'COMPLETED' ? 4 : int(0, 4);
        const order = {
          id: id(), requestId: request.id, orderNumber: `ATAR-${issuedAt.toISOString().slice(0, 10).replace(/-/g, '')}-${request.id.slice(-6).toUpperCase()}`,
          fulfillmentStatus: steps[reached], issuedAt, promisedDate: addDays(issuedAt, winner.leadTimeDays ?? 15), notes: chance(0.3) ? 'Entregar con remito y certificado de calidad.' : null,
          createdAt: issuedAt, updatedAt: issuedAt,
        };
        rows.purchaseOrder.push(order);
        rows.requestEvent.push({ id: id(), requestId: request.id, type: 'ORDER_ISSUED', title: 'Orden de compra emitida', detail: `OC ${order.orderNumber} enviada a ${winner._supplier.company.name}.`, actorRole: 'BUYER', actorCompanyName: buyer.company.name, createdAt: issuedAt });
        notify(winnerUser.id, winner._supplier.company.id, 'ORDER_ISSUED', 'Recibiste la orden de compra', `${buyer.company.name} emitió la orden de compra de ${title}. Confirmala para empezar a preparar el pedido.`, `/dashboard/proveedor/pedidos/${request.id}`, issuedAt, { requestId: request.id });
        const eventFor = { CONFIRMED: ['ORDER_CONFIRMED', 'Orden confirmada'], IN_PRODUCTION: ['PRODUCTION_STARTED', 'Pedido en preparacion'], DISPATCHED: ['ORDER_DISPATCHED', 'Pedido despachado'], DELIVERED: ['ORDER_DELIVERED', 'Pedido entregado'] };
        let at = issuedAt;
        for (let k = 1; k <= reached; k += 1) {
          at = addDays(at, k === 2 ? int(1, Math.max(1, Math.floor((winner.leadTimeDays ?? 10) / 2))) : int(1, 3));
          if (at > TODAY) at = addHours(TODAY, -int(2, 30));
          const [type, label] = eventFor[steps[k]];
          rows.requestEvent.push({ id: id(), requestId: request.id, type, title: label, detail: `${winner._supplier.company.name} actualizó el pedido.`, actorRole: winner._seller ? 'SELLER' : 'SUPPLIER', actorCompanyName: winner._supplier.company.name, createdAt: at });
          for (const user of buyer.users) notify(user.id, buyer.company.id, 'FULFILLMENT_UPDATED', steps[k] === 'DELIVERED' ? 'Pedido entregado: confirma la recepcion' : label, `${winner._supplier.company.name}: ${label.toLowerCase()} (${title}).`, `/dashboard/comprador/solicitudes/${request.id}`, at, { requestId: request.id });
        }
        order.updatedAt = at;
        if (status === 'COMPLETED') {
          const doneAt = addDays(at, int(0, 3));
          request._completedAt = doneAt;
          rows.requestEvent.push({ id: id(), requestId: request.id, type: 'REQUEST_COMPLETED', title: 'Operacion completada', detail: `${buyer.company.name} confirmó la recepción.`, actorRole: 'BUYER', actorCompanyName: buyer.company.name, createdAt: doneAt });
          notify(winnerUser.id, winner._supplier.company.id, 'REQUEST_COMPLETED', 'Operacion completada', `${buyer.company.name} confirmó la recepción de ${title}.`, `/dashboard/proveedor/pedidos/${request.id}`, doneAt, { requestId: request.id });
          completed.push({ request, winner, doneAt, buyer, buyerUser });
        }
      }
    }
    if (status === 'CANCELLED') {
      const at = addDays(createdAt, int(1, 6));
      quotes.forEach((q) => (q.status = 'REJECTED'));
      rows.requestEvent.push({ id: id(), requestId: request.id, type: 'REQUEST_CANCELLED', title: 'Solicitud cancelada', detail: pick(['Se postergó la compra.', 'Lo resolvimos con stock propio.', 'Cambió la necesidad del cliente.']), actorRole: 'BUYER', actorCompanyName: buyer.company.name, createdAt: at });
    }
    const lastEvent = rows.requestEvent.filter((e) => e.requestId === request.id).reduce((m, e) => (e.createdAt > m ? e.createdAt : m), createdAt);
    request.updatedAt = lastEvent;
  }

  // ---- Operaciones cerradas: calificaciones, comisiones del vendedor y de ATAR
  const periodCode = (date) => date.toISOString().slice(0, 7);
  for (const { request, winner, doneAt, buyer, buyerUser } of completed) {
    if (chance(0.7)) {
      const score = pick([5, 5, 5, 4, 4, 4, 3, 5, 4, 2]);
      rows.supplierRating.push({
        id: id(), supplierCompanyId: winner.supplierCompanyId, buyerCompanyId: buyer.company.id, userId: buyerUser.id, authorName: `${buyerUser.firstName} ${buyerUser.lastName}`,
        score, comment: score >= 4 ? pick(['Cumplieron el plazo y la calidad es muy buena.', 'Excelente atención, muy recomendables.', 'Buen precio y entrega puntual.', null]) : pick(['Llegó con demora, pero la calidad bien.', 'Tuvimos que reclamar el remito.', null]),
        createdAt: addDays(doneAt, int(0, 4)), updatedAt: addDays(doneAt, int(0, 4)),
      });
    }
    if (winner._seller) {
      const paid = doneAt < daysAgo(30) || chance(0.3);
      rows.sellerCommission.push({
        id: id(), requestId: request.id, quoteId: winner.id, supplierCompanyId: winner.supplierCompanyId, sellerUserId: winner._seller.id,
        baseAmount: winner.netAmount, ratePercent: winner.sellerFeePercent, amount: winner.sellerFeeAmount, currency: 'ARS',
        status: paid ? 'PAID' : 'PENDING', paidAt: paid ? addDays(doneAt, int(5, 20)) : null, markedPaidByUserId: paid ? winner._supplier.owner.id : null,
        createdAt: doneAt, updatedAt: doneAt,
      });
    }
    rows.billingCommission.push({
      id: id(), companyId: winner.supplierCompanyId, requestId: request.id, quoteId: winner.id, ruleId: rule.id, ruleVersion: rule.version,
      commissionType: 'SUCCESS_FEE', payer: 'SUPPLIER', baseAmount: winner.netAmount, ratePercentSnapshot: winner.platformFeePercent, fixedAmountSnapshot: null,
      commissionAmount: winner.platformFeeAmount, currency: 'ARS', status: 'CONFIRMED', generatedAt: doneAt, confirmedAt: doneAt,
      metadata: { source: 'request.completed' }, createdAt: doneAt, updatedAt: doneAt, _period: periodCode(doneAt),
    });
  }

  // ---- Liquidaciones mensuales de ATAR (septiembre a noviembre; diciembre sigue abierto)
  const PERIODS = [
    { code: '2026-09', status: 'CLOSED', paidRatio: 1 },
    { code: '2026-10', status: 'CLOSED', paidRatio: 0.9 },
    { code: '2026-11', status: 'ISSUED', paidRatio: 0.45 },
  ];
  let docSeq = 0;
  for (const period of PERIODS) {
    const [y, m] = period.code.split('-').map(Number);
    const startsAt = new Date(Date.UTC(y, m - 1, 1, 3));
    const endsAt = new Date(Date.UTC(y, m, 1, 2, 59, 59));
    const generatedAt = new Date(Date.UTC(y, m, 1, 12));
    const dueAt = addDays(generatedAt, settings.dueDays);
    const periodRow = { id: id(), code: period.code, startsAt, endsAt, status: period.status, generatedAt, closedAt: period.status === 'CLOSED' ? addDays(dueAt, 3) : null, dueAt, createdAt: generatedAt, updatedAt: generatedAt };
    rows.billingPeriod.push(periodRow);
    const groups = new Map();
    const group = (companyId, currency) => {
      const k = `${companyId}|${currency}`;
      if (!groups.has(k)) groups.set(k, { companyId, currency, commissions: [], charges: [] });
      return groups.get(k);
    };
    rows.billingCommission.filter((c) => c._period === period.code).forEach((c) => group(c.companyId, c.currency).commissions.push(c));
    for (const { sub, plan } of subscriptions) {
      if (sub.startedAt > endsAt || (sub.cancelledAt && sub.cancelledAt < startsAt)) continue;
      const charge = { id: id(), companyId: sub.companyId, subscriptionId: sub.id, periodCode: period.code, description: `Plan ${plan.name} · ${period.code}`, amount: plan.priceMonthly, currency: plan.currency, settlementId: null, createdAt: generatedAt };
      rows.billingCharge.push(charge);
      group(sub.companyId, plan.currency).charges.push(charge);
    }
    for (const g of groups.values()) {
      docSeq += 1;
      const baseTotal = round2(g.commissions.reduce((s, c) => s + c.baseAmount, 0));
      const commissionTotal = round2(g.commissions.reduce((s, c) => s + c.commissionAmount, 0));
      const chargesTotal = round2(g.charges.reduce((s, c) => s + c.amount, 0));
      const grandTotal = round2(commissionTotal + chargesTotal);
      const roll = rand();
      let status = roll < period.paidRatio ? 'PAID' : period.status === 'CLOSED' ? 'OVERDUE' : roll < period.paidRatio + 0.15 ? 'PARTIALLY_PAID' : 'ISSUED';
      const settlement = {
        id: id(), periodId: periodRow.id, companyId: g.companyId, currency: g.currency, payer: 'SUPPLIER', operationsCount: g.commissions.length,
        baseTotal, commissionTotal, adjustmentsTotal: 0, chargesTotal, grandTotal, status, documentNumber: `ATAR-${period.code.replace('-', '')}-${String(docSeq).padStart(6, '0')}`,
        issuedAt: generatedAt, dueAt, paidAt: null, createdAt: generatedAt, updatedAt: generatedAt,
        overdueNotifiedAt: status === 'OVERDUE' ? addDays(dueAt, 1) : null,
      };
      g.commissions.forEach((c) => Object.assign(c, { periodId: periodRow.id, settlementId: settlement.id, status: status === 'PAID' ? 'PAID' : 'INVOICED' }));
      g.charges.forEach((c) => (c.settlementId = settlement.id));
      const supplier = suppliers.find((s) => s.company.id === g.companyId);
      const pay = (amount, paymentStatus, at) =>
        rows.billingPayment.push({
          id: id(), settlementId: settlement.id, method: 'MANUAL_TRANSFER', status: paymentStatus, amount, currency: g.currency,
          externalReference: `ATAR-BILLING-${period.code}-COMPANY-${g.companyId}-${crypto.randomBytes(4).toString('hex')}`,
          receiptName: `comprobante-${settlement.documentNumber}.pdf`, receiptMimeType: 'application/pdf', receiptSize: 48211,
          receiptBase64: Buffer.from(`Comprobante de transferencia ${settlement.documentNumber} (demo)`).toString('base64'),
          registeredByUserId: supplier?.owner.id ?? null, confirmedByUserId: paymentStatus === 'CONFIRMED' ? admin?.id ?? null : null,
          paidAt: at, confirmedAt: paymentStatus === 'CONFIRMED' ? addDays(at, 1) : null, createdAt: at, updatedAt: at,
        });
      if (status === 'PAID') {
        const at = addDays(generatedAt, int(2, settings.dueDays));
        settlement.paidAt = addDays(at, 1);
        g.commissions.forEach((c) => (c.paidAt = settlement.paidAt));
        pay(grandTotal, 'CONFIRMED', at);
      } else if (status === 'PARTIALLY_PAID') {
        pay(round2(grandTotal / 2), 'CONFIRMED', addDays(generatedAt, 4));
      } else if (status === 'ISSUED' && chance(0.5)) {
        pay(grandTotal, 'PENDING', addDays(generatedAt, int(5, 12))); // en validación
      }
      rows.billingSettlement.push(settlement);
      if (supplier) {
        notify(supplier.owner.id, supplier.company.id, 'BILLING_SETTLEMENT_ISSUED', `Liquidación ${settlement.documentNumber}`, `Tu liquidación de ${period.code} es de ${g.currency === 'USD' ? 'US$ ' + grandTotal : money(grandTotal)}. Vence el ${dueAt.toISOString().slice(0, 10)}.`, '/dashboard/proveedor/facturacion', generatedAt, { settlementId: settlement.id });
      }
    }
  }
  rows.billingAuditLog.push({ id: id(), actorUserId: admin?.id ?? null, action: 'GENERATE_PERIOD', entity: 'BillingPeriod', entityId: rows.billingPeriod[rows.billingPeriod.length - 1].id, previousValue: null, newValue: { code: '2026-11' }, reason: 'Generación mensual', createdAt: new Date(Date.UTC(2026, 11, 1, 12)) });

  // ---- Notas de los proveedores sobre sus clientes (CRM)
  for (const { winner, buyer } of sample(completed, 25)) {
    const author = winner._seller ?? winner._supplier.owner;
    rows.customerNote.push({ id: id(), supplierCompanyId: winner.supplierCompanyId, buyerCompanyId: buyer.company.id, authorUserId: author.id, authorName: `${author.firstName} ${author.lastName}`, body: pick(['Compra todos los meses en temporada de cosecha.', 'Prefiere pagar con e-cheq a 30 días.', 'Muy exigente con el gramaje, mandar certificado.', 'Llamar antes de despachar: la planta cierra a las 16.', 'Potencial para big bags el año que viene.']), createdAt: addDays(winner.createdAt, int(1, 10)) });
  }

  // ---- Vendedores que se ofrecen a representar otra empresa
  const withSellers = suppliers.filter((s) => s.sellers.length);
  for (let k = 0; k < 3 && withSellers.length > 1; k += 1) {
    const from = withSellers[k];
    const to = suppliers.find((s) => s !== from && !s.sellers.length && s.specialties.some((sp) => from.specialties.includes(sp)));
    if (!to) continue;
    const at = daysAgo(int(1, 6));
    rows.representationRequest.push({ id: id(), companyId: to.company.id, sellerUserId: from.sellers[0].id, direction: 'SELLER_TO_COMPANY', status: 'PENDING', message: `Hola, soy vendedor en ${from.company.city} y me interesa representar a ${to.company.name} en mi zona.`, createdByUserId: from.sellers[0].id, createdAt: at, updatedAt: at });
  }

  // ------------------------------------------------------------ escribir
  const clean = (list) => list.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('_'))));
  const order = [
    'company', 'user', 'membership', 'supplierProfile', 'supplierReferencePrice', 'sellerInvitation', 'representationRequest', 'positioningSubscription',
    'request', 'requestItem', 'requestTargetSupplier', 'requestAssignment', 'quote', 'quoteItem', 'quoteRevision', 'requestEvent', 'purchaseOrder',
    'conversation', 'conversationMessage', 'supplierRating', 'customerNote', 'sellerCommission',
    'billingPeriod', 'billingSettlement', 'billingCommission', 'billingCharge', 'billingPayment', 'billingAuditLog', 'notification',
  ];
  for (const model of order) {
    const data = clean(rows[model]);
    for (let i = 0; i < data.length; i += 500) await prisma[model].createMany({ data: data.slice(i, i + 500) });
    console.log(`  ${model}: ${data.length}`);
  }
  const awarded = rows.request.filter((r) => r._awardedQuoteId);
  for (let i = 0; i < awarded.length; i += 50) {
    await prisma.$transaction(awarded.slice(i, i + 50).map((r) => prisma.request.update({ where: { id: r.id }, data: { awardedQuoteId: r._awardedQuoteId, updatedAt: r.updatedAt } })));
  }
  console.log(`  solicitudes adjudicadas: ${awarded.length}`);
  return { suppliers: suppliers.length, buyers: buyers.length };
}

async function main() {
  if (!process.argv.includes('--confirmar')) {
    console.log('Esto VACÍA la base. Corré con --confirmar.');
    return;
  }
  console.log('Borrando…');
  await wipe();
  console.log('Poblando…');
  const result = await populate();
  // Codigos de trazabilidad, entregas, comisiones por entrega y facturas.
  await backfillTraceCodes(prisma, { apply: true });
  await migrateLegacyOperations(prisma, { apply: true });
  console.log('Listo:', result);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
