import { MAX_PROMOTED_SLOTS } from './positioning-plans';

/**
 * Reordena una lista ya ordenada por el criterio del comprador (cercania,
 * precio, calificacion) segun los planes pagos:
 *
 * - Lider (tier 3) va primero y Destacado (tier 2) despues, conservando entre
 *   ellos el orden del criterio. Como maximo MAX_PROMOTED_SLOTS lugares
 *   promocionados: el resto de la lista sigue siendo organica.
 * - Visible (tier 1) no cambia el orden en ATARIA: solo lleva la etiqueta y
 *   desempata (ver tierTieBreak).
 *
 * Solo recibe proveedores que ya venden lo pedido: un plan nunca hace
 * aparecer a quien no corresponde.
 */
export function applyPositioning<T>(sorted: T[], tierOf: (item: T) => number): T[] {
  const promoted = sorted
    .filter((item) => tierOf(item) >= 2)
    .sort((a, b) => tierOf(b) - tierOf(a))
    .slice(0, MAX_PROMOTED_SLOTS);
  const promotedSet = new Set(promoted);
  return [...promoted, ...sorted.filter((item) => !promotedSet.has(item))];
}

/** Desempate a favor de quien tiene plan (mayor tier primero). */
export function tierTieBreak(a: number, b: number) {
  return b - a;
}

export function featuredLabel(tier: number) {
  return tier > 0 ? 'Destacado' : null;
}
