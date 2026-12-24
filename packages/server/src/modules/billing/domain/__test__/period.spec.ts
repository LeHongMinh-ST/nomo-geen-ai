import { describe, expect, it } from 'vitest';
import { addDaysToDateString } from '../../../../shared/time/vietnam-time.js';
import { addMonths, currentPeriod, expiresOnOf } from '../period.js';
import type { QuotaState } from '../quota.types.js';
import {
  type PaidSubscriptionRuleInput,
  startPreview,
} from '../subscription-rules.js';
import { transferContentOf } from '../transfer-content.js';

const freeUsage = (): Record<'QUESTION' | 'SCAN', QuotaState> => ({
  QUESTION: { kind: 'QUESTION', used: 0, limit: 1, resetsOn: null },
  SCAN: { kind: 'SCAN', used: 0, limit: 1, resetsOn: null },
});

function subscription(
  overrides: Partial<PaidSubscriptionRuleInput> = {},
): PaidSubscriptionRuleInput {
  return {
    id: 'sub-1',
    planId: 'plan-a',
    months: 1,
    carriedMonths: 0,
    startsOn: '2026-12-01',
    expiresOn: '2026-12-31',
    ...overrides,
  };
}

describe('billing period', () => {
  it('adds calendar months from the original start and clamps month-end', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 2)).toBe('2026-03-31');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-12-15', -1)).toBe('2026-11-15');
  });

  it('finds the current billing period from the original start date', () => {
    expect(currentPeriod('2026-01-31', '2026-01-31')).toEqual({
      start: '2026-01-31',
      nextStart: '2026-02-28',
      index: 0,
    });
    expect(currentPeriod('2026-01-31', '2026-02-28')).toEqual({
      start: '2026-02-28',
      nextStart: '2026-03-31',
      index: 1,
    });
    expect(currentPeriod('2026-01-31', '2026-03-30')).toEqual({
      start: '2026-02-28',
      nextStart: '2026-03-31',
      index: 1,
    });
    expect(currentPeriod('2026-01-01', '2026-03-31')).toEqual({
      start: '2026-03-01',
      nextStart: '2026-04-01',
      index: 2,
    });
  });

  it('computes the last usable day with carried months', () => {
    expect(expiresOnOf('2026-12-01', 1)).toBe('2026-12-31');
    expect(expiresOnOf('2026-12-24', 1, 2)).toBe('2027-03-23');
    expect(addDaysToDateString(expiresOnOf('2026-01-01', 3), 1)).toBe(
      '2026-04-01',
    );
  });
});

describe('subscription start rules', () => {
  const today = '2026-12-24';

  it('starts today when there is no active subscription', () => {
    expect(
      startPreview({
        today,
        subscriptions: [
          subscription({ startsOn: '2026-10-01', expiresOn: '2026-10-31' }),
        ],
        targetPlanId: 'plan-a',
        usage: freeUsage(),
      }),
    ).toEqual({ startsOn: today, carriedMonths: 0, dropsCurrentPlan: false });
  });

  it('continues after paidThrough when the same plan still has quota', () => {
    expect(
      startPreview({
        today,
        subscriptions: [
          subscription(),
          subscription({
            id: 'sub-2',
            startsOn: '2027-01-01',
            expiresOn: '2027-02-28',
            months: 2,
          }),
        ],
        targetPlanId: 'plan-a',
        usage: freeUsage(),
      }),
    ).toEqual({
      startsOn: '2027-03-01',
      carriedMonths: 0,
      dropsCurrentPlan: false,
    });
  });

  it('carries unstarted whole months when an exhausted 3-month plan is renewed', () => {
    const usage = freeUsage();
    usage.QUESTION = { kind: 'QUESTION', used: 1, limit: 1, resetsOn: null };
    expect(
      startPreview({
        today,
        subscriptions: [
          subscription({
            startsOn: '2026-12-01',
            expiresOn: '2027-02-28',
            months: 3,
          }),
        ],
        targetPlanId: 'plan-a',
        usage,
      }),
    ).toEqual({
      startsOn: today,
      carriedMonths: 2,
      dropsCurrentPlan: true,
    });
  });

  it('carries whole months of chained subscriptions and drops the current plan on switch', () => {
    const usage = freeUsage();
    usage.SCAN = { kind: 'SCAN', used: 1, limit: 1, resetsOn: null };
    expect(
      startPreview({
        today,
        subscriptions: [
          subscription(),
          subscription({
            id: 'sub-2',
            startsOn: '2027-01-01',
            expiresOn: '2027-02-28',
            months: 2,
          }),
        ],
        targetPlanId: 'plan-a',
        usage,
      }),
    ).toEqual({ startsOn: today, carriedMonths: 2, dropsCurrentPlan: true });

    expect(
      startPreview({
        today,
        subscriptions: [subscription()],
        targetPlanId: 'plan-b',
        usage: freeUsage(),
      }),
    ).toEqual({ startsOn: today, carriedMonths: 0, dropsCurrentPlan: true });
  });

  it('ignores unlimited and disabled limits when deciding exhaustion', () => {
    const usage = freeUsage();
    usage.QUESTION = {
      kind: 'QUESTION',
      used: 99,
      limit: null,
      resetsOn: null,
    };
    usage.SCAN = { kind: 'SCAN', used: 99, limit: 0, resetsOn: null };
    expect(
      startPreview({
        today,
        subscriptions: [subscription()],
        targetPlanId: 'plan-a',
        usage,
      }),
    ).toEqual({
      startsOn: '2027-01-01',
      carriedMonths: 0,
      dropsCurrentPlan: false,
    });
  });
});

describe('transfer content', () => {
  it('uses NOMO plus the last 8 hex chars uppercase', () => {
    expect(transferContentOf('019a2b3c-4d5e-7f60-8a9b-0c1d2e3f4a5b')).toBe(
      'NOMO2E3F4A5B',
    );
  });
});
