import type { CatalogCategoryForPrompt } from './request-assistant.ai';

/**
 * Fichas por familia de producto: que datos necesita un vendedor para cotizar
 * cada renglon. ATARIA pregunta los obligatorios que falten antes de mostrar
 * proveedores.
 *
 * Las fichas propias (abajo) son las de rafia que ya revisamos con vendedores:
 * tela tubular y tela plana. Para el resto de los rubros se usan los campos
 * del catalogo como guia, pero solo la cantidad es obligatoria (no frenamos la
 * busqueda por datos que todavia no validamos).
 */

export type SheetField = {
  label: string;
  required: boolean;
  /** Como se mide o que confirmar; lo lee ATARIA y se muestra en la ficha. */
  hint?: string;
  options?: string[];
};

export type ProductSheet = {
  /** Nombre de la familia; es lo que devuelve Claude en `family`. */
  label: string;
  /** Rubro del catalogo con el que se buscan proveedores. */
  category: string;
  /** Palabras con las que el cliente suele nombrarla. */
  aliases: string[];
  /** Unidades en las que se pide. */
  units: string[];
  /** Que tener en cuenta al interpretar el pedido. */
  guidance?: string;
  fields: SheetField[];
  /** true: los campos obligatorios se preguntan antes de buscar proveedores. */
  strict: boolean;
};

export const QUANTITY_FIELD = 'Cantidad';
export const UNIT_FIELD = 'Unidad';

export const OWN_SHEETS: ProductSheet[] = [
  {
    label: 'Tela tubular',
    category: 'Rollos y Telas',
    aliases: ['tela tubular', 'manga', 'tubular de rafia', 'tejido tubular'],
    units: ['metros', 'kg'],
    guidance:
      'Tela de rafia de polipropileno tejida en forma de manga (sin costura lateral), para hacer bolsas. El ancho se mide con la manga aplanada: es el ancho de boca, en cm. Si el cliente dice solo "ancho", confirma que es el de boca, con la tela doblada. Se pide en metros o en kilos: si no lo dijo, pregunta cual.',
    strict: true,
    fields: [
      {
        label: 'Ancho de boca',
        required: true,
        hint: 'Con la tela doblada (manga aplanada), en cm',
      },
      { label: 'Gramaje', required: true, hint: 'En g/m²' },
      { label: 'Laminado', required: false, options: ['No', 'Sí'] },
      {
        label: 'Fuelle',
        required: false,
        options: ['Sin fuelle', 'Con fuelle'],
      },
      {
        label: 'Color',
        required: false,
        options: ['Natural', 'Blanco', 'Otro'],
      },
      { label: 'Tratamiento UV', required: false, options: ['No', 'Sí'] },
      {
        label: 'Impresión',
        required: false,
        options: ['Sin impresión', '1 color', '2 colores', 'Más colores'],
      },
    ],
  },
  {
    label: 'Tela plana',
    category: 'Rollos y Telas',
    aliases: ['tela plana', 'tela de rafia', 'tejido plano', 'rollo de rafia'],
    units: ['metros', 'kg'],
    guidance:
      'Tela de rafia de polipropileno tejida plana (abierta), en rollos. El ancho es el de la tela abierta, en cm. Si dice "plana tubular" u otra mezcla, pregunta si es plana o tubular. Se pide en metros o en kilos: si no lo dijo, pregunta cual.',
    strict: true,
    fields: [
      { label: 'Ancho', required: true, hint: 'Tela abierta, en cm' },
      { label: 'Gramaje', required: true, hint: 'En g/m²' },
      {
        label: 'Laminado',
        required: false,
        options: ['No', '1 cara', '2 caras'],
      },
      {
        label: 'Color',
        required: false,
        options: ['Natural', 'Blanco', 'Otro'],
      },
      { label: 'Tratamiento UV', required: false, options: ['No', 'Sí'] },
      {
        label: 'Impresión',
        required: false,
        options: ['Sin impresión', '1 color', '2 colores', 'Más colores'],
      },
    ],
  },
];

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** Ficha de un rubro del catalogo: sus campos como guia, solo la cantidad obligatoria. */
function catalogSheet(category: CatalogCategoryForPrompt): ProductSheet {
  return {
    label: category.label,
    category: category.label,
    aliases: category.searchKeywords,
    units: [],
    strict: false,
    fields: category.fields.map((field) => ({
      label: field.label,
      required: false,
      options: field.options.length ? field.options : undefined,
    })),
  };
}

/** Todas las familias: las propias primero, despues los rubros del catalogo. */
export function allSheets(catalog: CatalogCategoryForPrompt[]): ProductSheet[] {
  return [...OWN_SHEETS, ...catalog.map(catalogSheet)];
}

/** La ficha que corresponde a la familia que eligio Claude (o al rubro). */
export function findSheet(
  family: string,
  catalog: CatalogCategoryForPrompt[],
): ProductSheet | null {
  const wanted = normalize(family);
  if (!wanted) return null;
  return (
    allSheets(catalog).find((sheet) => normalize(sheet.label) === wanted) ??
    null
  );
}

/** Datos obligatorios que le faltan a un renglon para que el vendedor pueda cotizar. */
export function missingFields(
  line: {
    quantity: number | null;
    unit: string;
    specs: Record<string, string>;
  },
  sheet: ProductSheet | null,
): string[] {
  const missing: string[] = [];
  if (line.quantity === null) missing.push(QUANTITY_FIELD);
  if (!sheet?.strict) return missing;
  // En telas, 1500 "a secas" no alcanza: hay que saber si son metros o kilos.
  if (line.quantity !== null && sheet.units.length && !line.unit.trim())
    missing.push(UNIT_FIELD);
  for (const field of sheet.fields) {
    if (field.required && !line.specs[field.label]?.trim())
      missing.push(field.label);
  }
  return missing;
}

/** Las fichas como texto para Claude (va en el contexto cacheado). */
export function renderSheets(catalog: CatalogCategoryForPrompt[]) {
  const blocks = allSheets(catalog).map((sheet) => {
    const aliases = sheet.aliases.length
      ? ` (también: ${sheet.aliases.join(', ')})`
      : '';
    const header = `Familia: ${sheet.label}${aliases} — ${
      sheet.strict
        ? 'FICHA COMPLETA: preguntá los datos [OBLIGATORIO] que falten'
        : 'campos como guía, solo la cantidad es obligatoria'
    }`;
    const units = sheet.units.length
      ? [`  Unidades: ${sheet.units.join(' o ')}`]
      : [];
    const guidance = sheet.guidance
      ? [`  Cómo interpretarla: ${sheet.guidance}`]
      : [];
    const fields = sheet.fields.map((field) => {
      const hint = field.hint ? ` (${field.hint})` : '';
      const options = field.options?.length
        ? ` — opciones: ${field.options.join(' | ')}`
        : '';
      return `  - ${field.label}${hint}${field.required && sheet.strict ? ' [OBLIGATORIO]' : ''}${options}`;
    });
    return [
      header,
      ...units,
      ...guidance,
      ...(fields.length ? fields : ['  (sin campos)']),
    ].join('\n');
  });
  return `FICHAS POR FAMILIA (en "family" usá el nombre tal cual; si ninguna corresponde, ""):\n\n${blocks.join('\n\n')}`;
}
