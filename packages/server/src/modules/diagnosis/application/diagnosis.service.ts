import { Inject, Injectable } from '@nestjs/common';
import type {
  DiagnosisCandidate,
  DiagnosisCase,
  DiagnosisDomain,
  DiagnosisFeedback,
  DiagnosisRating,
} from '@prisma/client';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { MediaService } from '../../media-assets/application/media.service.js';
import { DISCLAIMER_TEXT } from '../domain/diagnosis.js';
import {
  DIAGNOSIS_REPOSITORY,
  type DiagnosisRepository,
} from '../domain/diagnosis.repository.js';
import {
  IMAGE_QUALITY_PORT,
  type ImageQualityPort,
} from '../domain/image-quality.port.js';
import { CropRouterService } from './crop-router.service.js';

export interface CreateDiagnosisCaseDto {
  mediaIds: string[];
  speciesId?: string;
  domain?: DiagnosisDomain;
  unitId?: string;
  siteId?: string;
  originConversationId?: string;
  idempotencyKey?: string;
  clientRequestId?: string;
}

type DiagnosisCaseWithRelations = DiagnosisCase & {
  candidates?: DiagnosisCandidate[];
  feedback?: DiagnosisFeedback[];
};

interface ResolvedFingerprintInput {
  mediaIds: string[];
  unitId: string | null;
  siteId: string | null;
  speciesId: string | null;
  subjectDomain: DiagnosisDomain;
  originConversationId: string | null;
}

@Injectable()
export class DiagnosisService {
  constructor(
    @Inject(DIAGNOSIS_REPOSITORY)
    private readonly repo: DiagnosisRepository,
    private readonly media: MediaService,
    @Inject(IMAGE_QUALITY_PORT)
    private readonly qualityGate: ImageQualityPort,
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly cropRouter: CropRouterService,
  ) {}

  async createCase(
    actor: { householdId: string },
    input: CreateDiagnosisCaseDto,
  ) {
    const idempotencyKey = resolveIdempotencyKey(input);
    const unit = input.unitId
      ? await this.findOwnedUnit(actor.householdId, input.unitId)
      : null;
    if (input.siteId) {
      await this.assertOwnedSite(actor.householdId, input.siteId);
    }
    if (unit && input.siteId && unit.siteId !== input.siteId) {
      throw badRequest(
        'UNIT_SITE_MISMATCH',
        'Đơn vị sản xuất không thuộc khu vực sản xuất đã chọn.',
      );
    }
    let conversationContext: Record<string, unknown> | null = null;
    if (input.originConversationId) {
      conversationContext = await this.assertOwnedConversation(
        actor.householdId,
        input.originConversationId,
      );
    }
    if (input.domain && unit && unit.domain !== input.domain) {
      throw badRequest(
        'DIAGNOSIS_DOMAIN_MISMATCH',
        'Lĩnh vực chẩn đoán không khớp lĩnh vực của đơn vị sản xuất.',
        { domain: input.domain, unitDomain: unit.domain },
      );
    }
    const initialSpeciesId = input.speciesId ?? unit?.speciesId ?? null;
    const speciesDomain = this.cropRouter.domainOfSpecies(initialSpeciesId);
    if (input.domain && speciesDomain && input.domain !== speciesDomain) {
      throw badRequest(
        'DIAGNOSIS_DOMAIN_MISMATCH',
        'Lĩnh vực chẩn đoán không khớp loài đã chọn.',
        {
          domain: input.domain,
          speciesDomain,
          speciesId: initialSpeciesId,
        },
      );
    }
    const route = await this.cropRouter.resolve({
      householdId: actor.householdId,
      requestedDomain: input.domain ?? null,
      requestedSpeciesId: input.speciesId ?? null,
      unitId: input.unitId ?? null,
      unitDomain: unit?.domain ?? null,
      unitSpeciesId: unit?.speciesId ?? null,
      conversationContext,
    });

    const resolved: ResolvedFingerprintInput = {
      mediaIds: input.mediaIds,
      unitId: input.unitId ?? null,
      siteId: input.siteId ?? unit?.siteId ?? null,
      speciesId: route.speciesId,
      subjectDomain: route.domain,
      originConversationId: input.originConversationId ?? null,
    };
    const expectedFingerprint = fingerprintOf(resolved);

    if (idempotencyKey) {
      const existing = await this.repo.findCaseByIdempotencyKey(
        actor.householdId,
        idempotencyKey,
      );
      if (existing) {
        return this.present(replayOrConflict(existing, expectedFingerprint));
      }
    }

    const assets = await this.media.assertOwnedReady(
      actor.householdId,
      input.mediaIds,
    );
    const quality = this.qualityGate.assess(
      assets.map((asset) => ({
        mime: asset.mime,
        sizeBytes: asset.sizeBytes,
      })),
    );
    const subjectRef = this.cropRouter.subjectRefForRoute(route);
    const baseInput = {
      householdId: actor.householdId,
      unitId: resolved.unitId,
      siteId: resolved.siteId,
      originConversationId: resolved.originConversationId,
      idempotencyKey,
      subjectDomain: resolved.subjectDomain,
      subjectRef,
      mediaIds: input.mediaIds,
      quality: { ...quality },
    };

    if (!quality.acceptable) {
      const created = await this.createOrReplay(
        actor.householdId,
        idempotencyKey,
        expectedFingerprint,
        () =>
          this.repo.createCase({
            ...baseInput,
            status: 'NEEDS_RETAKE',
          }),
      );
      return this.present(created);
    }

    const created = await this.createOrReplay(
      actor.householdId,
      idempotencyKey,
      expectedFingerprint,
      () =>
        this.prisma.$transaction(async (tx) => {
          const diagnosisCase = await this.repo.createCase(
            {
              ...baseInput,
              status: 'ANALYZING',
            },
            tx,
          );
          await this.outbox.add(tx, {
            type: 'diagnosis.analysis.requested',
            aggregateId: diagnosisCase.id,
            householdId: actor.householdId,
            payload: { caseId: diagnosisCase.id },
          });
          return diagnosisCase;
        }),
    );
    return this.present(created);
  }

  async listCases(householdId: string) {
    const cases = await this.repo.listCases(householdId);
    return cases.map((item) => this.present(item));
  }

  async getCase(householdId: string, id: string) {
    const diagnosisCase = await this.repo.findCaseById(id);
    if (!diagnosisCase || diagnosisCase.householdId !== householdId) {
      throw notFound(
        'DIAGNOSIS_CASE_NOT_FOUND',
        'Không tìm thấy ca chẩn đoán.',
      );
    }
    return this.present(diagnosisCase);
  }

  async selectCandidate(
    householdId: string,
    caseId: string,
    selectedCandidateId: string,
  ) {
    const diagnosisCase = await this.repo.findCaseById(caseId);
    if (!diagnosisCase || diagnosisCase.householdId !== householdId) {
      throw notFound(
        'DIAGNOSIS_CASE_NOT_FOUND',
        'Không tìm thấy ca chẩn đoán.',
      );
    }
    if (
      !diagnosisCase.candidates.some(
        (candidate) => candidate.id === selectedCandidateId,
      )
    ) {
      throw notFound(
        'DIAGNOSIS_CANDIDATE_NOT_FOUND',
        'Không tìm thấy ứng viên chẩn đoán trong ca này.',
      );
    }
    const updated = await this.repo.setSelectedCandidate(
      caseId,
      selectedCandidateId,
    );
    return this.present(updated);
  }

  async feedback(
    householdId: string,
    caseId: string,
    input: {
      rating: DiagnosisRating;
      actualResult?: string;
      note?: string;
    },
  ) {
    const diagnosisCase = await this.repo.findCaseById(caseId);
    if (!diagnosisCase || diagnosisCase.householdId !== householdId) {
      throw notFound(
        'DIAGNOSIS_CASE_NOT_FOUND',
        'Không tìm thấy ca chẩn đoán.',
      );
    }
    return this.repo.upsertFeedback({
      caseId,
      householdId,
      rating: input.rating,
      actualResult: input.actualResult,
      note: input.note,
    });
  }

  private async findOwnedUnit(householdId: string, unitId: string) {
    const unit = await this.prisma.productionUnit.findFirst({
      where: {
        id: unitId,
        site: { farm: { householdId } },
      },
      select: { id: true, siteId: true, speciesId: true, domain: true },
    });
    if (!unit) {
      throw notFound(
        'PRODUCTION_UNIT_NOT_FOUND',
        'Không tìm thấy đơn vị sản xuất thuộc hộ.',
      );
    }
    return unit;
  }

  private async assertOwnedSite(householdId: string, siteId: string) {
    const site = await this.prisma.site.findFirst({
      where: { id: siteId, farm: { householdId } },
      select: { id: true },
    });
    if (!site) {
      throw notFound(
        'SITE_NOT_FOUND',
        'Không tìm thấy khu vực sản xuất thuộc hộ.',
      );
    }
  }

  private async assertOwnedConversation(
    householdId: string,
    conversationId: string,
  ): Promise<Record<string, unknown>> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, householdId },
      select: { id: true, context: true },
    });
    if (!conversation) {
      throw notFound(
        'CONVERSATION_NOT_FOUND',
        'Không tìm thấy cuộc trò chuyện thuộc hộ.',
      );
    }
    return asRecord(conversation.context);
  }

  private async createOrReplay(
    householdId: string,
    idempotencyKey: string | null,
    expectedFingerprint: string,
    create: () => Promise<DiagnosisCase>,
  ): Promise<DiagnosisCaseWithRelations> {
    try {
      return await create();
    } catch (error) {
      if (
        idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.repo.findCaseByIdempotencyKey(
          householdId,
          idempotencyKey,
        );
        if (existing) {
          return replayOrConflict(existing, expectedFingerprint);
        }
      }
      throw error;
    }
  }

  private present(diagnosisCase: DiagnosisCaseWithRelations) {
    return {
      caseId: diagnosisCase.id,
      status: diagnosisCase.status,
      subjectDomain: diagnosisCase.subjectDomain,
      unitId: diagnosisCase.unitId ?? null,
      siteId: diagnosisCase.siteId ?? null,
      speciesId: resolvedSpeciesIdOfSubjectRef(diagnosisCase.subjectRef),
      originConversationId: diagnosisCase.originConversationId ?? null,
      selectedCandidateId: diagnosisCase.selectedCandidateId ?? null,
      mediaIds: asStringArray(diagnosisCase.mediaIds),
      quality: diagnosisCase.quality ?? null,
      candidates: (diagnosisCase.candidates ?? []).map((candidate) => ({
        candidateId: candidate.id,
        profileId: candidate.profileId,
        knowledgeVersion: candidate.knowledgeVersion,
        label: candidate.label,
        confidence: candidate.confidence,
        severity: candidate.severity,
        observedSymptoms: asStringArray(candidate.observedSymptoms),
        adviceRefs: asStringArray(candidate.adviceRefs),
        chemicalAllowed: candidate.chemicalAllowed,
        rank: candidate.rank,
      })),
      disclaimer: DISCLAIMER_TEXT,
      disclaimerVersion: diagnosisCase.disclaimerVersion,
      modelVersion: diagnosisCase.modelVersion,
      kbVersion: diagnosisCase.kbVersion,
      policyVersion: diagnosisCase.policyVersion,
      errorCode: diagnosisCase.errorCode,
      createdAt: diagnosisCase.createdAt,
      completedAt: diagnosisCase.completedAt,
    };
  }
}

function resolveIdempotencyKey(input: CreateDiagnosisCaseDto): string | null {
  const explicit = input.idempotencyKey?.trim() || undefined;
  const alias = input.clientRequestId?.trim() || undefined;
  if (explicit && alias && explicit !== alias) {
    throw badRequest(
      'IDEMPOTENCY_KEY_CONFLICT',
      'idempotencyKey và clientRequestId không khớp nhau.',
    );
  }
  return explicit ?? alias ?? null;
}

function fingerprintOf(input: ResolvedFingerprintInput): string {
  return JSON.stringify({
    mediaIds: input.mediaIds,
    unitId: input.unitId,
    siteId: input.siteId,
    speciesId: input.speciesId,
    subjectDomain: input.subjectDomain,
    originConversationId: input.originConversationId,
  });
}

function replayOrConflict(
  existing: DiagnosisCaseWithRelations,
  expectedFingerprint: string,
): DiagnosisCaseWithRelations {
  const existingFingerprint = fingerprintOf({
    mediaIds: asStringArray(existing.mediaIds),
    unitId: existing.unitId ?? null,
    siteId: existing.siteId ?? null,
    speciesId: declaredSpeciesIdOfSubjectRef(existing.subjectRef),
    subjectDomain: existing.subjectDomain,
    originConversationId: existing.originConversationId ?? null,
  });
  if (existingFingerprint !== expectedFingerprint) {
    throw conflict(
      'IDEMPOTENCY_KEY_CONFLICT',
      'Idempotency key đã được dùng cho yêu cầu chẩn đoán khác.',
      { caseId: existing.id },
    );
  }
  return existing;
}

function declaredSpeciesIdOfSubjectRef(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const speciesId = (value as Record<string, unknown>).speciesId;
  return typeof speciesId === 'string' ? speciesId : null;
}

function resolvedSpeciesIdOfSubjectRef(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const declared = declaredSpeciesIdOfSubjectRef(record);
  if (declared) return declared;
  if (
    typeof record.cropRouting === 'object' &&
    record.cropRouting !== null &&
    !Array.isArray(record.cropRouting)
  ) {
    const inferred = (record.cropRouting as Record<string, unknown>)
      .inferredSpeciesId;
    return typeof inferred === 'string' ? inferred : null;
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
