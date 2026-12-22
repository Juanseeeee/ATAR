import type { HomeBriefingRecord } from '@/lib/atar-api';
import type { ShowcaseItem } from './advisor-home';

/**
 * Inicio de ATARIA: los pendientes del perfil (del servidor) como botones que
 * le preguntan a ATARIA por el detalle.
 */

/** Cuántos botones entran en el inicio sin achicar demasiado la pantalla. */
const MAX_ITEMS = 8;
/** Con menos de estos, se completan con los que están en cero (se ve estable). */
const MIN_ITEMS = 4;

const TONE_ORDER = { alert: 0, info: 1, good: 2 } as const;

export function briefingItems(briefing: HomeBriefingRecord | null, ask: (text: string) => void): ShowcaseItem[] {
  return (briefing?.items ?? []).map((item) => ({
    value: item.value,
    text: item.value === 1 ? item.singular : item.label,
    short: item.short,
    tone: item.tone,
    detail: item.detail,
    onClick: () => ask(item.ask),
  }));
}

/** Primero lo que hay que resolver; si sobra lugar, lo que está en cero. */
export function pickHomeItems(items: ShowcaseItem[]): ShowcaseItem[] {
  const rank = (item: ShowcaseItem) => TONE_ORDER[item.tone ?? 'info'];
  const withValue = items.filter((item) => item.value).sort((a, b) => rank(a) - rank(b));
  const empty = items.filter((item) => !item.value);
  const picked = withValue.slice(0, MAX_ITEMS);
  return picked.length >= MIN_ITEMS ? picked : [...picked, ...empty.slice(0, MIN_ITEMS - picked.length)];
}

/** "2 órdenes de compra sin confirmar y 1 pedido atrasado" (solo lo urgente), para la voz. */
export function briefingSpeech(briefing: HomeBriefingRecord | null) {
  const parts = (briefing?.items ?? [])
    .filter((item) => item.value > 0 && item.tone === 'alert')
    .map((item) => `${item.value} ${item.value === 1 ? item.singular : item.label}`);
  if (!parts.length) return '';
  return parts.length === 1 ? `tenés ${parts[0]}` : `tenés ${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}
