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

export interface SafetyDecisionPort {
  evaluatePreHarvest(query: SafetyEvaluationQuery): Promise<SafetyEvaluation>;
  getLatestSafetyState(
    householdId: string,
    unitIds: string[],
  ): Promise<SafetyContextSnapshot>;
}
