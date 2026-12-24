import { addDaysToDateString } from '../../../shared/time/vietnam-time.js';
import { currentPeriod } from './period.js';
import type { QuotaState, UsageKind } from './quota.types.js';

export interface PaidSubscriptionRuleInput {
  id: string;
  planId: string;
  months: number;
  carriedMonths: number;
  startsOn: string;
  expiresOn: string;
}

export interface StartPreview {
  startsOn: string;
  carriedMonths: number;
  dropsCurrentPlan: boolean;
}

export interface StartPreviewInput {
  today: string;
  subscriptions: PaidSubscriptionRuleInput[];
  targetPlanId: string;
  usage: Record<UsageKind, QuotaState>;
}

function totalMonths(sub: PaidSubscriptionRuleInput): number {
  return sub.months + sub.carriedMonths;
}

function exhausted(state: QuotaState): boolean {
  return state.limit !== null && state.limit > 0 && state.used >= state.limit;
}

function unstartedMonths(
  sub: PaidSubscriptionRuleInput,
  today: string,
): number {
  const index = currentPeriod(sub.startsOn, today).index;
  return Math.max(0, totalMonths(sub) - (index + 1));
}

/**
 * Single source of truth for when a new paid subscription starts and whether
 * the current plan is cut short. Mirrors the rules table in design.md.
 */
export function startPreview(input: StartPreviewInput): StartPreview {
  const valid = input.subscriptions
    .filter((sub) => sub.expiresOn >= input.today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const current = [...valid]
    .reverse()
    .find((sub) => sub.startsOn <= input.today && sub.expiresOn >= input.today);
  if (!current) {
    return {
      startsOn: input.today,
      carriedMonths: 0,
      dropsCurrentPlan: valid.length > 0,
    };
  }
  if (current.planId !== input.targetPlanId) {
    return {
      startsOn: input.today,
      carriedMonths: 0,
      dropsCurrentPlan: true,
    };
  }
  if (!exhausted(input.usage.QUESTION) && !exhausted(input.usage.SCAN)) {
    let paidThrough = current.expiresOn;
    for (const sub of valid) {
      if (sub.expiresOn > paidThrough) paidThrough = sub.expiresOn;
    }
    return {
      startsOn: addDaysToDateString(paidThrough, 1),
      carriedMonths: 0,
      dropsCurrentPlan: false,
    };
  }
  const futureChained = valid.filter((sub) => sub !== current);
  const carriedMonths =
    unstartedMonths(current, input.today) +
    futureChained.reduce((sum, sub) => sum + totalMonths(sub), 0);
  return {
    startsOn: input.today,
    carriedMonths,
    dropsCurrentPlan: true,
  };
}
