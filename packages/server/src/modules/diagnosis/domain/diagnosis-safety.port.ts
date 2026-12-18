export const DIAGNOSIS_SAFETY_READ_PORT = Symbol('DIAGNOSIS_SAFETY_READ_PORT');

export interface DiagnosisSafetyQuery {
  householdId: string;
  unitId?: string | null;
  siteId?: string | null;
}

export interface DiagnosisHarvestSafety {
  /** True only when SafetyDecision has complete data for the scope and verdict A. */
  harvestWindowKnown: boolean;
  verdict: 'A' | 'B' | 'C';
  dataCompleteness: number;
  policyVersion: string;
}

export interface DiagnosisSafetyReadPort {
  getHarvestSafety(
    query: DiagnosisSafetyQuery,
  ): Promise<DiagnosisHarvestSafety>;
}
