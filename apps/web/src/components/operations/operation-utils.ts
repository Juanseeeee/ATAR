import type { DeliveryStatus, OperationFilePayload, OperationState } from '@/lib/atar-api';

export const OPERATION_FILE_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const MAX_BYTES = 5 * 1024 * 1024;

/** Lee un archivo del input como base64 para mandarlo a la API (max 5 MB). */
export function readOperationFile(file: File): Promise<OperationFilePayload> {
  if (file.size > MAX_BYTES) {
    return Promise.reject(new Error('El archivo supera los 5 MB.'));
  }
  if (!OPERATION_FILE_ACCEPT.split(',').includes(file.type)) {
    return Promise.reject(new Error('Subí un PDF o una foto (JPG, PNG o WEBP).'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve({ name: file.name, mimeType: file.type, data: result.slice(result.indexOf(',') + 1) });
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

/** Numero escrito a la argentina: "80.000,50", "80000,5", "3.000" (miles) o "1200.5". */
export function parseAmount(value: string) {
  const raw = value.trim().replace(/\s/g, '');
  if (!raw) return undefined;
  const parsed = raw.includes(',')
    ? Number(raw.replace(/\./g, '').replace(',', '.'))
    : /^\d{1,3}(\.\d{3})+$/.test(raw)
      ? Number(raw.replace(/\./g, ''))
      : Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function qty(value: number | null | undefined) {
  if (typeof value !== 'number') return '—';
  return value.toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

export function money(value: number | null | undefined, currency: string) {
  if (typeof value !== 'number') return '—';
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

export function shortDate(value: string | null | undefined) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}

export function dateTime(value: string | null | undefined) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export const DELIVERY_TONE: Record<DeliveryStatus, string> = {
  IN_TRANSIT: 'bg-sky-100 text-sky-700',
  RECEIVED: 'bg-emerald-100 text-emerald-700',
  RECEIVED_WITH_DIFFERENCES: 'bg-amber-100 text-amber-800',
  REJECTED: 'bg-rose-100 text-rose-700',
};

export const STATE_TONE: Record<OperationState, string> = {
  PENDING_APPROVAL: 'bg-slate-100 text-slate-700',
  IN_PREPARATION: 'bg-indigo-100 text-indigo-700',
  IN_TRANSIT: 'bg-sky-100 text-sky-700',
  PARTIAL: 'bg-amber-100 text-amber-800',
  COMPLETED: 'bg-emerald-100 text-emerald-700',
};

export function receiptLink(token: string) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return `${origin}/recepcion/${token}`;
}
