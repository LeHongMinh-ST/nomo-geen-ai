import type { PlanStatus, UsageKind } from '@prisma/client';

export type { UsageKind };

export interface QuotaState {
  kind: UsageKind;
  used: number;
  limit: number | null;
  /** YYYY-MM-DD Vietnam time; null when there is no next period. */
  resetsOn: string | null;
}

/** Shared by every branch of one assistant turn. */
export interface TurnCharge {
  ref: string;
  charged: boolean;
  answered: boolean;
}

export function createTurnCharge(ref: string): TurnCharge {
  return { ref, charged: false, answered: false };
}

export interface PlanSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthlyPriceVnd: number;
  questionLimit: number | null;
  scanLimit: number | null;
  status: PlanStatus;
}

export interface BillingSnapshot {
  /** Null while the household has no active paid subscription. */
  plan: PlanSummary | null;
  subscription: { id: string; startsOn: string; expiresOn: string } | null;
  /** Last day of the contiguous paid chain; null when there is no active subscription. */
  paidThrough: string | null;
  usage: Record<UsageKind, QuotaState>;
}
