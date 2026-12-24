import type {
  DiagnosisCandidate,
  DiagnosisCase,
  DiagnosisDomain,
  DiagnosisFeedback,
  DiagnosisRating,
  DiagnosisStatus,
  Prisma,
} from '@prisma/client';

export const DIAGNOSIS_REPOSITORY = Symbol('DIAGNOSIS_REPOSITORY');

export interface CreateDiagnosisCaseInput {
  householdId: string;
  unitId?: string | null;
  siteId?: string | null;
  originConversationId?: string | null;
  idempotencyKey?: string | null;
  subjectDomain: DiagnosisDomain;
  subjectRef?: Record<string, unknown> | null;
  mediaIds: string[];
  status: DiagnosisStatus;
  quality?: Record<string, unknown>;
  errorCode?: string;
}

export interface CompleteCaseInput {
  status: DiagnosisStatus;
  subjectRef?: Record<string, unknown> | null;
  quality?: Record<string, unknown>;
  disclaimerVersion?: string;
  modelVersion?: string;
  kbVersion?: string;
  policyVersion?: string;
  errorCode?: string;
  candidates: Array<{
    profileId: string | null;
    knowledgeVersion: number | null;
    label: string;
    confidence: number;
    severity: string | null;
    observedSymptoms: string[];
    adviceRefs: string[];
    chemicalAllowed: boolean;
    rank: number;
  }>;
}

export interface DiagnosisRepository {
  createCase(
    input: CreateDiagnosisCaseInput,
    tx?: Prisma.TransactionClient,
  ): Promise<DiagnosisCase>;
  findCaseById(id: string): Promise<
    | (DiagnosisCase & {
        candidates: DiagnosisCandidate[];
        feedback: DiagnosisFeedback[];
      })
    | null
  >;
  findCaseByIdempotencyKey(
    householdId: string,
    idempotencyKey: string,
  ): Promise<
    | (DiagnosisCase & {
        candidates: DiagnosisCandidate[];
        feedback: DiagnosisFeedback[];
      })
    | null
  >;
  listCases(householdId: string): Promise<DiagnosisCase[]>;
  completeCase(
    id: string,
    input: CompleteCaseInput,
    tx?: Prisma.TransactionClient,
  ): Promise<DiagnosisCase>;
  setStatus(
    id: string,
    status: DiagnosisStatus,
    errorCode?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DiagnosisCase>;
  setSelectedCandidate(
    caseId: string,
    selectedCandidateId: string,
  ): Promise<
    DiagnosisCase & {
      candidates: DiagnosisCandidate[];
      feedback: DiagnosisFeedback[];
    }
  >;
  upsertFeedback(input: {
    caseId: string;
    householdId: string;
    rating: DiagnosisRating;
    actualResult?: string;
    note?: string;
  }): Promise<DiagnosisFeedback>;
}
