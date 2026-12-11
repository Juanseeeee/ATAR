/**
 * Datos del titular de ATAR para los textos legales (Términos, Privacidad y
 * Cookies). Completar acá: las páginas los toman de este único lugar.
 *
 * Mientras un dato esté en null, las páginas no lo muestran y remiten a la
 * página de Contacto, así se pueden publicar sin textos de relleno.
 */
export const LEGAL = {
  /** Razón social del titular, p. ej. "Hampitech Solutions S.A.S.". */
  entityName: null as string | null,
  /** Identificación tributaria (CUIT en Argentina). */
  taxId: null as string | null,
  /** Domicilio legal completo. */
  address: null as string | null,
  /** Email para consultas legales y pedidos sobre datos personales. */
  privacyEmail: null as string | null,
  /** Fecha de la versión vigente de los textos (mostrar en castellano). */
  lastUpdated: '11 de diciembre de 2026',
};

/** Nombre con el que se identifica al titular en los textos. */
export function legalEntityLabel() {
  return LEGAL.entityName ? `${LEGAL.entityName} ("ATAR")` : 'ATAR';
}

/**
 * Normativa de datos personales por país donde opera la plataforma. Se usa
 * en la Política de privacidad (ley aplicable y autoridad a la que reclamar).
 */
export const DATA_PROTECTION_BY_COUNTRY: { country: string; law: string }[] = [
  { country: 'Argentina', law: 'Ley 25.326 de Protección de los Datos Personales y su normativa complementaria.' },
  { country: 'Bolivia', law: 'Constitución Política del Estado (acción de protección de privacidad) y normativa aplicable.' },
  { country: 'Chile', law: 'Ley 19.628 sobre Protección de la Vida Privada y sus modificaciones.' },
  { country: 'Colombia', law: 'Ley Estatutaria 1581 de 2012 y sus decretos reglamentarios.' },
  { country: 'Costa Rica', law: 'Ley 8968 de Protección de la Persona frente al Tratamiento de sus Datos Personales.' },
  { country: 'Ecuador', law: 'Ley Orgánica de Protección de Datos Personales.' },
  { country: 'México', law: 'Ley Federal de Protección de Datos Personales en Posesión de los Particulares.' },
  { country: 'Nicaragua', law: 'Ley 787 de Protección de Datos Personales.' },
  { country: 'Panamá', law: 'Ley 81 de 2019 sobre Protección de Datos Personales.' },
  { country: 'Perú', law: 'Ley 29733 de Protección de Datos Personales y su reglamento.' },
  { country: 'República Dominicana', law: 'Ley 172-13 sobre Protección de Datos de Carácter Personal.' },
  { country: 'Uruguay', law: 'Ley 18.331 de Protección de Datos Personales.' },
  {
    country: 'Paraguay, Venezuela, Guatemala, El Salvador y Honduras',
    law: 'Garantías constitucionales de hábeas data y la normativa de protección de datos vigente en cada país.',
  },
];
