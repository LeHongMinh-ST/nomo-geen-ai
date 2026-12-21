import type {
  CaptureCommit,
  CaptureSession,
  CaptureTurn,
  EntityDraft,
} from '@prisma/client';

export const CAPTURE_REPOSITORY = Symbol('CAPTURE_REPOSITORY');

export interface CreateCaptureSessionInput {
  householdId: string;
  accountId: string;
  conversationId?: string;
  context: Record<string, unknown>;
  expiresAt: Date;
}

export interface CaptureRepository {
  createSession(input: CreateCaptureSessionInput): Promise<CaptureSession>;
  findSessionById(id: string): Promise<CaptureSession | null>;
  findOpenSessionByConversation(
    conversationId: string,
  ): Promise<CaptureSession | null>;
  updateSession(
    id: string,
    data: {
      state?: CaptureSession['state'];
      draftVersion?: number;
      discardReason?: string | null;
      lastActivityAt?: Date;
      expiresAt?: Date;
      providerVersions?: Record<string, unknown>;
    },
  ): Promise<CaptureSession>;
  listTurns(sessionId: string): Promise<CaptureTurn[]>;
  findTurnByClientTurnId(
    sessionId: string,
    clientTurnId: string,
  ): Promise<CaptureTurn | null>;
  addTurn(input: {
    sessionId: string;
    clientTurnId?: string;
    turnIndex: number;
    role: CaptureTurn['role'];
    modality: CaptureTurn['modality'];
    transcript?: string;
    normalizedText?: string;
    extractedSlots?: unknown;
    assistantQuestion?: string;
    redactNames?: Array<string | null | undefined>;
  }): Promise<CaptureTurn>;
  listDrafts(sessionId: string): Promise<EntityDraft[]>;
  replaceDrafts(
    sessionId: string,
    drafts: Array<{
      operation: EntityDraft['operation'];
      entityType: EntityDraft['entityType'];
      targetId?: string | null;
      baseVersion?: number | null;
      payload: Record<string, unknown>;
      fieldProvenance: unknown[];
      missingRequired: string[];
      missingRecommended: string[];
      warnings: string[];
      status: EntityDraft['status'];
    }>,
  ): Promise<EntityDraft[]>;
  updateDraft(
    id: string,
    data: {
      targetId?: string | null;
      baseVersion?: number | null;
      payload?: Record<string, unknown>;
      fieldProvenance?: unknown[];
      missingRequired?: string[];
      missingRecommended?: string[];
      warnings?: string[];
      status?: EntityDraft['status'];
    },
  ): Promise<EntityDraft>;
  findCommitByKey(idempotencyKey: string): Promise<CaptureCommit | null>;
}

export interface DraftViewModel {
  draftId: string;
  operation: EntityDraft['operation'];
  entityType: EntityDraft['entityType'];
  targetId?: string | null;
  baseVersion?: number | null;
  payload: Record<string, unknown>;
  fieldProvenance: unknown[];
  missingRequired: string[];
  missingRecommended: string[];
  warnings: string[];
  status: EntityDraft['status'];
}
