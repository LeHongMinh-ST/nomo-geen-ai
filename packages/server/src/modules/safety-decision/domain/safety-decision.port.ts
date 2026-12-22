import type { SafetyContextSnapshot } from '../../../shared/context/context-snapshot.js';

export const SAFETY_DECISION_PORT = Symbol('SAFETY_DECISION_PORT');

export type SafetyVerdict = 'A' | 'B' | 'C';
export type SafetyDataCompleteness = 'COMPLETE' | 'PARTIAL' | 'MISSING';

export interface SafetyEvidenceRef {
  type: 'EVENT_LOG' | 'SAFETY_WINDOW' | 'SAFETY_CHECK';
  id: string;
}

export interface SafetyEvaluationQuery {
  householdId: string;
  question: string;
  unitId?: string;
  siteId?: string;
}

export interface SafetyEvaluation {
  available: boolean;
  verdict: SafetyVerdict | null;
  dataCompleteness: SafetyDataCompleteness;
  safeFrom?: string;
  remainingDays?: number;
  reasonCodes: string[];
  evidenceRefs: SafetyEvidenceRef[];
  policyVersion: string;
  message?: string;
}

/** Answer built only from the household's records and approved catalogs. */
export interface RecordedAnswer {
  text: string;
  citations: Array<{ source: string; type: string; id: string }>;
  policyVersion: string;
}

export interface SafetyDecisionPort {
  evaluatePreHarvest(query: SafetyEvaluationQuery): Promise<SafetyEvaluation>;
  /** Internal VietGAP checklist for one crop/herd; never a certificate. */
  reviewStandards(input: {
    householdId: string;
    accountId: string;
    unitId: string;
    unitLabel: string;
  }): Promise<RecordedAnswer>;
  /** Null when the product is not in the approved catalog. */
  reviewProduct(input: {
    householdId: string;
    unitId: string;
    unitLabel: string;
    productText: string;
  }): Promise<RecordedAnswer | null>;
  getLatestSafetyState(
    householdId: string,
    unitIds: string[],
  ): Promise<SafetyContextSnapshot>;
}
