import { feeBreakdown, feeFactor, grossUnitPrice } from './fees';

describe('fees', () => {
  it('suma la comisión de ATAR y la del vendedor al neto', () => {
    const rates = { platformPercent: 1, sellerPercent: 1 };
    expect(feeFactor(rates)).toBeCloseTo(1.02);
    expect(feeBreakdown(100000, rates)).toEqual({
      netAmount: 100000,
      platformFeeAmount: 1000,
      sellerFeeAmount: 1000,
      grossAmount: 102000,
    });
  });

  it('con vendedor al 0,5%', () => {
    expect(feeBreakdown(2000, { platformPercent: 1, sellerPercent: 0.5 })).toEqual({
      netAmount: 2000,
      platformFeeAmount: 20,
      sellerFeeAmount: 10,
      grossAmount: 2030,
    });
  });

  it('sin vendedor (atiende el dueño) solo suma ATAR', () => {
    const b = feeBreakdown(1234.56, { platformPercent: 1, sellerPercent: 0 });
    expect(b.sellerFeeAmount).toBe(0);
    expect(b.grossAmount).toBe(1246.91);
  });

  it('precio unitario bruto con 4 decimales', () => {
    expect(grossUnitPrice(1234.5678, { platformPercent: 1, sellerPercent: 1 })).toBe(1259.2592);
  });
});
