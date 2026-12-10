import { applyPositioning, featuredLabel } from './positioning-rank';

describe('applyPositioning', () => {
  const tier = (x: { tier: number }) => x.tier;
  const list = (...tiers: number[]) => tiers.map((t, i) => ({ id: `s${i}`, tier: t }));

  it('sin planes conserva el orden orgánico', () => {
    const items = list(0, 0, 0);
    expect(applyPositioning(items, (x) => tier(x))).toEqual(items);
  });

  it('Líder primero, después Destacado; Visible no se mueve', () => {
    const items = list(0, 1, 2, 0, 3);
    expect(applyPositioning(items, (x) => tier(x)).map((x) => x.id)).toEqual(['s4', 's2', 's0', 's1', 's3']);
  });

  it('como máximo 3 lugares promocionados', () => {
    const items = list(0, 2, 2, 2, 2);
    expect(applyPositioning(items, (x) => tier(x)).map((x) => x.id)).toEqual(['s1', 's2', 's3', 's0', 's4']);
  });

  it('etiqueta Destacado para cualquier plan', () => {
    expect(featuredLabel(0)).toBeNull();
    expect(featuredLabel(1)).toBe('Destacado');
  });
});
