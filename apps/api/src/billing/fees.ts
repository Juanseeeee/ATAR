import { roundMoney } from './billing.util';

/**
 * Comisiones sumadas al precio de la cotizacion.
 *
 * El vendedor carga su precio neto. Al cliente se le muestra el neto mas la
 * comision de ATAR y la del vendedor: precio = neto x (1 + (atar% + vendedor%) / 100).
 * ATAR le factura su parte al proveedor en la liquidacion mensual (como antes)
 * y el proveedor le paga la suya al vendedor. Funcion unica: la formula no se
 * repite en otro lado.
 */

export type FeeRates = {
  /** Comision de ATAR (1 = 1%). */
  platformPercent: number;
  /** Comision del vendedor (1 = 1%); 0 si la venta no tiene vendedor. */
  sellerPercent: number;
};

export type FeeBreakdown = {
  netAmount: number;
  platformFeeAmount: number;
  sellerFeeAmount: number;
  /** Lo que paga el cliente: neto + comisiones. */
  grossAmount: number;
};

const round4 = (value: number) =>
  Math.round((value + Number.EPSILON) * 10000) / 10000;

export function feeFactor(rates: FeeRates) {
  return 1 + (rates.platformPercent + rates.sellerPercent) / 100;
}

/**
 * Precio unitario que ve el cliente. Con 4 decimales para que cantidad x
 * precio cierre con el total aun en pedidos de miles de metros.
 */
export function grossUnitPrice(netUnitPrice: number, rates: FeeRates) {
  return round4(netUnitPrice * feeFactor(rates));
}

export function feeBreakdown(netAmount: number, rates: FeeRates): FeeBreakdown {
  const net = roundMoney(netAmount);
  const platformFeeAmount = roundMoney((net * rates.platformPercent) / 100);
  const sellerFeeAmount = roundMoney((net * rates.sellerPercent) / 100);
  return {
    netAmount: net,
    platformFeeAmount,
    sellerFeeAmount,
    grossAmount: roundMoney(net + platformFeeAmount + sellerFeeAmount),
  };
}

/** Porcentaje permitido para la comision del vendedor (decision de ATAR). */
export const SELLER_COMMISSION_OPTIONS = [0.5, 1] as const;
