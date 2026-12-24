import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import type {
  CompleteCaseInput,
  CreateDiagnosisCaseInput,
  DiagnosisRepository,
} from '../domain/diagnosis.repository.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaDiagnosisRepository implements DiagnosisRepository {
  constructor(private readonly prisma: PrismaService) {}

  createCase(input: CreateDiagnosisCaseInput, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    return db.diagnosisCase.create({
      data: {
        id: uuidv7(),
        householdId: input.householdId,
        unitId: input.unitId ?? null,
        siteId: input.siteId ?? null,
        originConversationId: input.originConversationId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        subjectDomain: input.subjectDomain,
        subjectRef: input.subjectRef ? json(input.subjectRef) : undefined,
        mediaIds: json(input.mediaIds),
        status: input.status,
        quality: input.quality ? json(input.quality) : undefined,
        errorCode: input.errorCode,
      },
    });
  }

  findCaseById(id: string) {
    return this.prisma.diagnosisCase.findUnique({
      where: { id },
      include: { candidates: { orderBy: { rank: 'asc' } }, feedback: true },
    });
  }

  findCaseByIdempotencyKey(householdId: string, idempotencyKey: string) {
    return this.prisma.diagnosisCase.findUnique({
      where: {
        householdId_idempotencyKey: { householdId, idempotencyKey },
      },
      include: { candidates: { orderBy: { rank: 'asc' } }, feedback: true },
    });
  }

  listCases(householdId: string) {
    return this.prisma.diagnosisCase.findMany({
      where: { householdId },
      orderBy: { createdAt: 'desc' },
      include: { candidates: { orderBy: { rank: 'asc' } } },
    });
  }

  async completeCase(
    id: string,
    input: CompleteCaseInput,
    tx?: Prisma.TransactionClient,
  ) {
    const run = async (db: Prisma.TransactionClient) => {
      await db.diagnosisCandidate.deleteMany({ where: { caseId: id } });
      const updated = await db.diagnosisCase.update({
        where: { id },
        data: {
          status: input.status,
          ...(input.subjectRef !== undefined
            ? { subjectRef: json(input.subjectRef) }
            : {}),
          ...(input.quality ? { quality: json(input.quality) } : {}),
          disclaimerVersion: input.disclaimerVersion,
          modelVersion: input.modelVersion,
          kbVersion: input.kbVersion,
          policyVersion: input.policyVersion,
          errorCode: input.errorCode,
          completedAt: new Date(),
          candidates: {
            create: input.candidates.map((candidate) => ({
              id: uuidv7(),
              profileId: candidate.profileId,
              knowledgeVersion: candidate.knowledgeVersion,
              label: candidate.label,
              confidence: candidate.confidence,
              severity: candidate.severity,
              observedSymptoms: json(candidate.observedSymptoms),
              adviceRefs: json(candidate.adviceRefs),
              chemicalAllowed: candidate.chemicalAllowed,
              rank: candidate.rank,
            })),
          },
        },
      });
      return updated;
    };
    if (tx) return run(tx);
    return this.prisma.$transaction(run);
  }

  setStatus(
    id: string,
    status:
      | 'DRAFT'
      | 'QUALITY_CHECK'
      | 'ANALYZING'
      | 'COMPLETED'
      | 'NEEDS_RETAKE'
      | 'FAILED',
    errorCode?: string,
    tx?: Prisma.TransactionClient,
  ) {
    return (tx ?? this.prisma).diagnosisCase.update({
      where: { id },
      data: {
        status,
        ...(errorCode ? { errorCode } : {}),
        ...(status === 'COMPLETED' ||
        status === 'NEEDS_RETAKE' ||
        status === 'FAILED'
          ? { completedAt: new Date() }
          : {}),
      },
    });
  }

  setSelectedCandidate(caseId: string, selectedCandidateId: string) {
    return this.prisma.diagnosisCase.update({
      where: { id: caseId },
      data: { selectedCandidateId },
      include: { candidates: { orderBy: { rank: 'asc' } }, feedback: true },
    });
  }

  upsertFeedback(input: {
    caseId: string;
    householdId: string;
    rating: 'HELPFUL' | 'NOT_HELPFUL';
    actualResult?: string;
    note?: string;
  }) {
    return this.prisma.diagnosisFeedback.upsert({
      where: {
        caseId_householdId: {
          caseId: input.caseId,
          householdId: input.householdId,
        },
      },
      create: {
        id: uuidv7(),
        caseId: input.caseId,
        householdId: input.householdId,
        rating: input.rating,
        actualResult: input.actualResult,
        note: input.note,
      },
      update: {
        rating: input.rating,
        ...(input.actualResult !== undefined
          ? { actualResult: input.actualResult }
          : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
    });
  }
}
