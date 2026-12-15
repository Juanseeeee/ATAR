/**
 * Borrador de cotización que armó ATARIA y el vendedor abre en la solicitud
 * ("Ver solicitud"): se guarda en la sesión del navegador para que el
 * formulario de la solicitud arranque con los mismos precios, moneda y plazo.
 */
export type AtariaQuoteHandoff = {
  currency: string;
  leadTimeDays: number | null;
  notes: string | null;
  /** Por RequestItem.id: precio unitario (punto decimal) o no disponible. */
  items: Record<string, { unitPrice: number | null; unavailable: boolean }>;
  savedAt: number;
};

const KEY = (requestId: string) => `ataria-quote-draft:${requestId}`;
const MAX_AGE_MS = 2 * 60 * 60 * 1000;

export function saveQuoteHandoff(requestId: string, handoff: Omit<AtariaQuoteHandoff, 'savedAt'>) {
  try {
    sessionStorage.setItem(KEY(requestId), JSON.stringify({ ...handoff, savedAt: Date.now() }));
  } catch {
    // Sin sessionStorage (modo privado viejo): la solicitud abre sin precargar.
  }
}

export function readQuoteHandoff(requestId: string): AtariaQuoteHandoff | null {
  try {
    const raw = sessionStorage.getItem(KEY(requestId));
    if (!raw) return null;
    const value = JSON.parse(raw) as AtariaQuoteHandoff;
    if (!value || typeof value.savedAt !== 'number' || Date.now() - value.savedAt > MAX_AGE_MS) {
      sessionStorage.removeItem(KEY(requestId));
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export function clearQuoteHandoff(requestId: string) {
  try {
    sessionStorage.removeItem(KEY(requestId));
  } catch {
    // nada
  }
}

/**
 * Precio tal como lo escribe el vendedor: "1.100" o "1.100,50" (miles con
 * punto), "900,5", "0.125" o "12.5" (punto decimal). Un punto seguido de
 * exactamente tres cifras es de miles salvo que la parte entera sea 0.
 */
export function parsePriceInput(value: string) {
  const text = value.trim().replace(/[$\s]|USD|ARS|US/gi, '');
  if (!text) return Number.NaN;
  if (text.includes(',')) return Number(text.replace(/\./g, '').replace(',', '.'));
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(text)) return Number(text.replace(/\./g, ''));
  return Number(text);
}

/** Número para mostrar en un campo editable, con coma decimal: 0.125 → "0,125". */
export function priceToInput(value: number) {
  return value.toLocaleString('es-AR', { useGrouping: false, maximumFractionDigits: 6 });
}
