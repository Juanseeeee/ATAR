/**
 * CUIT / CUIL argentino: 11 dígitos con dígito verificador (módulo 11).
 * Acepta con o sin guiones ni espacios.
 */

const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const PREFIXES = ['20', '23', '24', '25', '26', '27', '30', '33', '34'];

export function cuitDigits(value: string | null | undefined) {
  return (value ?? '').replace(/\D/g, '');
}

export function isValidCuit(value: string | null | undefined) {
  const digits = cuitDigits(value);
  if (!/^\d{11}$/.test(digits)) return false;
  if (!PREFIXES.includes(digits.slice(0, 2))) return false;
  const sum = WEIGHTS.reduce(
    (total, weight, index) => total + weight * Number(digits[index]),
    0,
  );
  const rest = 11 - (sum % 11);
  const check = rest === 11 ? 0 : rest === 10 ? 9 : rest;
  return check === Number(digits[10]);
}

/** 30712345678 -> 30-71234567-8 */
export function formatCuit(value: string | null | undefined) {
  const digits = cuitDigits(value);
  if (digits.length !== 11) return value ?? '';
  return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`;
}
