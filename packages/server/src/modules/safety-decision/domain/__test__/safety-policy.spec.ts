import { describe, expect, it } from 'vitest';
import {
  evaluateApplication,
  evaluateStandards,
  type ProductLike,
  REASON,
  type StandardsCriteriaLike,
  selectTargetUse,
} from '../safety-policy.js';
import {
  computeSafeFrom,
  parseAppliedAt,
  parseSingleAppliedAt,
  remainingDays,
} from '../safety-time.js';

const NOW = new Date('2026-12-16T00:00:00.000Z');

const cropProduct: ProductLike = {
  productKey: 'TEST_CROP',
  version: 1,
  name: 'Test Crop',
  status: 'APPROVED',
  targetUses: [
    {
      id: 'use-produce',
      speciesId: 'CROP_CUCUMBER',
      outputType: 'PRODUCE',
      withholdDays: 6,
      contraindicated: false,
    },
    {
      id: 'use-meat',
      speciesId: null,
      outputType: 'MEAT',
      withholdDays: 14,
      contraindicated: false,
    },
    {
      id: 'use-egg',
      speciesId: null,
      outputType: 'EGG',
      withholdDays: null,
      contraindicated: true,
    },
    {
      id: 'use-milk',
      speciesId: null,
      outputType: 'MILK',
      withholdDays: null,
      contraindicated: false,
    },
  ],
};

describe('SafetyDecision time rules', () => {
  it('treats date-only appliedAt as 23:59 Asia/Ho_Chi_Minh', () => {
    const parsed = parseSingleAppliedAt('2026-12-15');
    expect(parsed.appliedAt.toISOString()).toBe('2026-12-15T16:59:00.000Z');
    expect(parsed.timePrecision).toBe('DAY');
  });

  it('computes safeFrom as appliedAt + withholdDays * 24h', () => {
    const appliedAt = parseSingleAppliedAt('2026-12-15').appliedAt;
    const safeFrom = computeSafeFrom(appliedAt, 7);
    expect(safeFrom.toISOString()).toBe('2026-12-22T16:59:00.000Z');
    expect(remainingDays(new Date('2026-12-15T07:30:00.000Z'), safeFrom)).toBe(
      8,
    );
  });

  it('uses the last dose when multiple doses are provided', () => {
    const parsed = parseAppliedAt({
      doses: ['2026-12-14T08:00:00+07:00', '2026-12-16T17:00:00+07:00'],
    });
    expect(parsed?.appliedAt.toISOString()).toBe('2026-12-16T10:00:00.000Z');
  });

  it('rejects impossible calendar dates', () => {
    expect(() => parseSingleAppliedAt('2026-02-30')).toThrow(/không hợp lệ/);
    expect(() => parseSingleAppliedAt('2026-02-31T10:00')).toThrow(
      /không hợp lệ/,
    );
    expect(() => parseSingleAppliedAt('2026-02-31T10:00:00+07:00')).toThrow(
      /không hợp lệ/,
    );
    expect(() => parseSingleAppliedAt('2026-13-01T10:00')).toThrow(
      /không hợp lệ/,
    );
    expect(() => parseSingleAppliedAt('2026-12-01T25:00')).toThrow(
      /không hợp lệ/,
    );
    expect(() => parseSingleAppliedAt('2026-02-31 10:00')).toThrow(
      /không hợp lệ/,
    );
    expect(() => parseSingleAppliedAt('2026-02-31T10:00:00.1234')).toThrow(
      /không hợp lệ/,
    );
    expect(() => parseSingleAppliedAt('December 15, 2026')).toThrow(
      /không hợp lệ/,
    );
  });

  it('accepts valid leap-day datetime', () => {
    const parsed = parseSingleAppliedAt('2024-02-29T10:00');
    expect(parsed.appliedAt.toISOString()).toBe('2024-02-29T03:00:00.000Z');
  });
});

describe('SafetyDecision PHI policy', () => {
  it('selects exact species over generic and takes the longest withhold', () => {
    const selected = selectTargetUse(cropProduct.targetUses, {
      outputType: 'PRODUCE',
      speciesId: 'CROP_CUCUMBER',
    });
    expect(selected.contraindicated).toBe(false);
    expect(selected.withholdDays).toBe(6);
  });

  it('never returns A when withholdDays is null or missing', () => {
    const result = evaluateApplication({
      product: cropProduct,
      outputType: 'MILK',
      speciesId: 'CROP_CUCUMBER',
      appliedAt: '2026-12-15',
      now: NOW,
      mode: 'PRE_ACTION',
    });
    expect(result.verdict).toBe('B');
    expect(result.reasonCodes).toContain(REASON.WITHHOLD_DAYS_MISSING);
    expect(result.safeFrom).toBeUndefined();
    expect(result.windowEligible).toBe(false);
    expect(result.dataCompleteness).toBeLessThan(100);
  });

  it('returns C with reasonCodes for contraindicated products and no window', () => {
    const result = evaluateApplication({
      product: cropProduct,
      outputType: 'EGG',
      speciesId: null,
      appliedAt: '2026-12-15',
      now: NOW,
      mode: 'PRE_ACTION',
    });
    expect(result.verdict).toBe('C');
    expect(result.reasonCodes).toContain(REASON.CONTRAINDICATED);
    expect(result.reasonCodes.length).toBeGreaterThan(0);
    expect(result.contraindicated).toBe(true);
    expect(result.safeFrom).toBeUndefined();
    expect(result.windowEligible).toBe(false);
  });

  it('caps unapproved and unknown products at B without dosage guidance', () => {
    const unapproved = evaluateApplication({
      product: { ...cropProduct, status: 'DRAFT' },
      outputType: 'PRODUCE',
      speciesId: 'CROP_CUCUMBER',
      appliedAt: '2026-12-15',
      now: NOW,
      mode: 'PRE_ACTION',
    });
    expect(unapproved.verdict).toBe('B');
    expect(unapproved.reasonCodes).toContain(REASON.PRODUCT_NOT_APPROVED);
    expect(unapproved.safeFrom).toBeUndefined();

    const missing = evaluateApplication({
      product: null,
      productKey: 'MISSING',
      outputType: 'PRODUCE',
      appliedAt: '2026-12-15',
      now: NOW,
      mode: 'PRE_ACTION',
    });
    expect(missing.verdict).toBe('B');
    expect(missing.reasonCodes).toContain(REASON.PRODUCT_NOT_FOUND);
    expect(missing.details.dosageGuidanceOmitted).toBe(true);
  });

  it('evaluates multiple output types differently for the same product', () => {
    const meat = evaluateApplication({
      product: cropProduct,
      outputType: 'MEAT',
      appliedAt: '2026-12-15',
      now: NOW,
      mode: 'PRE_ACTION',
    });
    const egg = evaluateApplication({
      product: cropProduct,
      outputType: 'EGG',
      appliedAt: '2026-12-15',
      now: NOW,
      mode: 'PRE_ACTION',
    });
    expect(meat.verdict).toBe('A');
    expect(meat.withholdDays).toBe(14);
    expect(meat.safeFrom?.toISOString()).toBe('2026-12-29T16:59:00.000Z');
    expect(egg.verdict).toBe('C');
  });

  it('marks PRE_HARVEST C while withhold window is active and A after safeFrom', () => {
    const active = evaluateApplication({
      product: cropProduct,
      outputType: 'PRODUCE',
      speciesId: 'CROP_CUCUMBER',
      appliedAt: '2026-12-15',
      now: new Date('2026-12-20T00:00:00.000Z'),
      mode: 'PRE_HARVEST',
    });
    expect(active.verdict).toBe('C');
    expect(active.reasonCodes).toContain(REASON.ACTIVE_WITHHOLD_WINDOW);
    const after = evaluateApplication({
      product: cropProduct,
      outputType: 'PRODUCE',
      speciesId: 'CROP_CUCUMBER',
      appliedAt: '2026-12-15',
      now: new Date('2026-12-23T00:00:00.000Z'),
      mode: 'PRE_HARVEST',
    });
    expect(after.verdict).toBe('A');
  });
});

describe('StandardsCriteria internal checklist', () => {
  const criteria: StandardsCriteriaLike = {
    key: 'VIETGAP_INTERNAL',
    version: 1,
    title: 'Checklist nội bộ',
    requires: [
      {
        key: 'PRODUCTION_SITE',
        title: 'Có hồ sơ khu vực sản xuất',
        ruleType: 'SITE_RECORD',
      },
      {
        key: 'JOURNAL',
        title: 'Có nhật ký sản xuất',
        ruleType: 'JOURNAL_EVENT',
      },
      {
        key: 'INPUT_SAFETY',
        title: 'Vật tư có kiểm tra an toàn',
        ruleType: 'INPUT_SAFETY',
      },
      {
        key: 'HARVEST_WITHHOLD',
        title: 'Không còn thời gian cách ly',
        ruleType: 'NO_ACTIVE_WITHHOLD',
      },
    ],
    status: 'APPROVED',
  };

  it('returns Chưa đủ dữ liệu and never A when data is missing', () => {
    const result = evaluateStandards(criteria, {
      scopeSpecified: false,
      events: [],
      inputEvents: [],
      activeWindows: [],
      checks: [],
    });
    expect(result.verdict).toBe('B');
    expect(result.dataCompleteness).toBeLessThan(100);
    expect(
      result.checklist.filter((item) => item.status === 'Chưa đủ dữ liệu')
        .length,
    ).toBeGreaterThan(0);
  });

  it('returns all Đạt and completeness 100 when evidence is sufficient', () => {
    const result = evaluateStandards(criteria, {
      scopeSpecified: true,
      siteRef: { siteId: 'site-1', farmId: 'farm-1' },
      events: [{ id: 'event-1', eventType: 'PLANTING' }],
      inputEvents: [
        {
          eventId: 'input-1',
          check: { id: 'check-1', verdict: 'A', reasonCodes: [] },
          window: null,
        },
      ],
      activeWindows: [],
      checks: [{ id: 'check-1', verdict: 'A' }],
    });
    expect(result.verdict).toBe('A');
    expect(result.dataCompleteness).toBe(100);
    expect(result.checklist.every((item) => item.status === 'Đạt')).toBe(true);
  });

  it('returns C with reasonCodes when an active withhold window remains', () => {
    const result = evaluateStandards(criteria, {
      scopeSpecified: true,
      siteRef: { siteId: 'site-1', farmId: 'farm-1' },
      events: [{ id: 'event-1', eventType: 'PLANTING' }],
      inputEvents: [
        {
          eventId: 'input-1',
          check: { id: 'check-1', verdict: 'A', reasonCodes: [] },
          window: { id: 'win-1', safeFrom: new Date(), status: 'ACTIVE' },
        },
      ],
      activeWindows: [{ id: 'win-1', safeFrom: new Date() }],
      checks: [{ id: 'check-1', verdict: 'A' }],
    });
    expect(result.verdict).toBe('C');
    expect(result.reasonCodes.length).toBeGreaterThan(0);
    expect(
      result.checklist.find((item) => item.key === 'HARVEST_WITHHOLD')?.status,
    ).toBe('Thiếu');
  });
});
