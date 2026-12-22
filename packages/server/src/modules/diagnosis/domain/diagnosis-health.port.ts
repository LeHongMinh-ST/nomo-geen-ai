import type {
  DiagnosisDomain,
  DiagnosisRating,
  DiagnosisStatus,
} from '@prisma/client';

export const DIAGNOSIS_HEALTH_READ_PORT = Symbol('DIAGNOSIS_HEALTH_READ_PORT');
export const DEFAULT_HEALTH_CASES_LIMIT = 10;

export interface DiagnosisHealthCandidateView {
  candidateId: string;
  profileId: string | null;
  knowledgeVersion: number | null;
  label: string;
  confidence: number;
  severity: string | null;
  observedSymptoms: string[];
  adviceRefs: string[];
  chemicalAllowed: boolean;
  rank: number;
}

export interface DiagnosisHealthFeedbackView {
  id: string;
  rating: DiagnosisRating;
  actualResult: string | null;
  note: string | null;
  createdAt: Date;
}

export interface DiagnosisHealthCaseView {
  caseId: string;
  status: DiagnosisStatus;
  subjectDomain: DiagnosisDomain;
  unitId: string | null;
  siteId: string | null;
  originConversationId: string | null;
  selectedCandidateId: string | null;
  createdAt: Date;
  completedAt: Date | null;
  primaryCandidate: DiagnosisHealthCandidateView | null;
  feedback: DiagnosisHealthFeedbackView | null;
}

export type DiagnosisHealthRiskLevel = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';

export interface DiagnosisHealthSummaryView {
  /** Total diagnosis cases owned by the household. */
  totalCases: number;
  /** Number of recent cases included in `cases`. */
  recentCaseCount: number;
  latestCaseId: string | null;
  latestStatus: DiagnosisStatus | null;
  latestAt: Date | null;
  statusCounts: Record<DiagnosisStatus, number>;
  riskLevel: DiagnosisHealthRiskLevel;
  warnings: string[];
}

export interface DiagnosisHealthView {
  available: true;
  summary: DiagnosisHealthSummaryView;
  cases: DiagnosisHealthCaseView[];
}

/** A photo diagnosed inside a conversation; no label until it has a result. */
export interface ConversationDiagnosisView {
  caseId: string;
  createdAt: Date;
  label?: string;
  confidence?: number;
  speciesId?: string;
  profileId?: string;
}

export interface DiagnosisHealthReadPort {
  getHouseholdHealth(
    householdId: string,
    options?: { limit?: number },
  ): Promise<DiagnosisHealthView>;
  /** Newest first. */
  listConversationCases(
    householdId: string,
    conversationId: string,
  ): Promise<ConversationDiagnosisView[]>;
}
