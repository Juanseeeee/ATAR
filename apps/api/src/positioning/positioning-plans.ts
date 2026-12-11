/**
 * Planes de posicionamiento por defecto. Se crean una sola vez; despues ATAR
 * los edita desde su panel (precio, textos, activo). El `tier` define cuanto
 * sube la empresa en ATARIA y en el directorio (ver positioning-rank.ts).
 */
export const DEFAULT_POSITIONING_PLANS = [
  {
    code: 'VISIBLE',
    name: 'Visible',
    tagline: 'Que te encuentren primero en tu rubro',
    tier: 1,
    priceMonthly: 49,
    currency: 'USD',
    sortOrder: 1,
    features: [
      'Etiqueta «Destacado» en tu ficha y en las recomendaciones de ATARIA',
      'Aparecés antes que los proveedores sin plan en el directorio',
      'A igualdad de condiciones, ATARIA te muestra primero',
    ],
  },
  {
    code: 'DESTACADO',
    name: 'Destacado',
    tagline: 'Entrá en las recomendaciones de ATARIA',
    tier: 2,
    priceMonthly: 149,
    currency: 'USD',
    sortOrder: 2,
    features: [
      'Todo lo del plan Visible',
      'Prioridad en las 5 opciones que ATARIA le recomienda al comprador cuando vendés lo que pide',
      'Por encima de los planes Visible en el directorio',
    ],
  },
  {
    code: 'LIDER',
    name: 'Líder',
    tagline: 'Sé la primera opción del comprador',
    tier: 3,
    priceMonthly: 349,
    currency: 'USD',
    sortOrder: 3,
    features: [
      'Todo lo del plan Destacado',
      'Primeros lugares en las recomendaciones de ATARIA de tus rubros',
      'Primero en el directorio de proveedores',
    ],
  },
] as const;

/** Como maximo cuantos lugares pagos entre las 5 opciones de ATARIA. */
export const MAX_PROMOTED_SLOTS = 3;
