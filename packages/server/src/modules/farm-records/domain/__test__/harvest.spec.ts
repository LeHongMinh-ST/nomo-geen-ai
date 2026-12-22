import {
  harvestSafetyOf,
  normalizeHarvest,
  summarizeHarvests,
} from '../harvest.js';

const event = (
  id: string,
  day: string,
  payload: Record<string, unknown>,
  correctsEventId: string | null = null,
) => ({
  id,
  unitId: 'u1',
  occurredAt: new Date(`2026-12-${day}T00:00:00Z`),
  timePrecision: 'DAY',
  payload,
  correctsEventId,
});

describe('harvest rules', () => {
  it('adds up per unit of measure and never mixes them', () => {
    const [summary] = summarizeHarvests(
      [
        event('a', '10', {
          quantity: 5,
          quantityUnit: 'kg',
          quality: 'good',
          safety: { status: 'CLEAR' },
        }),
        event('b', '12', {
          quantity: 3,
          quantityUnit: 'kg',
          quality: 'good',
          quantityApprox: true,
        }),
        event('c', '14', { quantity: 10, quantityUnit: 'bó' }),
        event('d', '15', {}),
      ],
      [{ id: 'u1', areaM2: 20 }],
    );
    expect(summary).toMatchObject({
      count: 4,
      withoutQuantity: 1,
      yieldKgPerM2: 0.4,
      qualityCounts: { good: 2 },
      safetyCounts: { CLEAR: 1, UNKNOWN: 3, WITHIN_WITHHOLD: 0 },
    });
    expect(summary?.totals).toEqual(
      expect.arrayContaining([
        { quantity: 8, unit: 'kg', approx: true },
        { quantity: 10, unit: 'bó', approx: false },
      ]),
    );
  });

  it('counts a corrected harvest once', () => {
    const [summary] = summarizeHarvests(
      [
        event('a', '10', { quantity: 5, quantityUnit: 'kg' }),
        event('b', '10', { quantity: 4, quantityUnit: 'kg' }, 'a'),
      ],
      [{ id: 'u1', areaM2: null }],
    );
    expect(summary).toMatchObject({ count: 1, yieldKgPerM2: null });
    expect(summary?.totals[0]?.quantity).toBe(4);
  });

  it('rejects values nobody can harvest', () => {
    for (const bad of [
      { quantity: 0, quantityUnit: 'kg' },
      { quantity: 5 },
      { quantity: 5, quantityUnit: 'thúng' },
      { quality: 'super' },
    ]) {
      expect(() => normalizeHarvest(bad)).toThrow();
    }
  });

  it('is only clear with a full record and no open waiting time', () => {
    expect(harvestSafetyOf({ verdict: 'A', dataCompleteness: 100 })).toBe(
      'CLEAR',
    );
    expect(harvestSafetyOf({ verdict: 'B', dataCompleteness: 0 })).toBe(
      'UNKNOWN',
    );
    expect(harvestSafetyOf({ verdict: 'C', dataCompleteness: 100 })).toBe(
      'WITHIN_WITHHOLD',
    );
  });
});
