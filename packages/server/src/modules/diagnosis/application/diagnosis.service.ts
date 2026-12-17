import { Inject, Injectable } from '@nestjs/common';
import type {
  DiagnosisCandidate,
  DiagnosisCase,
  DiagnosisFeedback,
  DiagnosisRating,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { notFound } from '../../../shared/errors/domain-error.js';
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

export interface CreateDiagnosisCaseDto {
  mediaIds: string[];
  speciesId?: string;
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
  ) {}

  async createCase(
    actor: { householdId: string },
    input: CreateDiagnosisCaseDto,
  ) {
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

    if (!quality.acceptable) {
      const created = await this.repo.createCase({
        householdId: actor.householdId,
        subjectDomain: 'CROP',
        subjectRef: input.speciesId
          ? { speciesId: input.speciesId }
          : undefined,
        mediaIds: input.mediaIds,
        status: 'NEEDS_RETAKE',
        quality: { ...quality },
      });
      return this.present(created);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const diagnosisCase = await this.repo.createCase(
        {
          householdId: actor.householdId,
          subjectDomain: 'CROP',
          subjectRef: input.speciesId
            ? { speciesId: input.speciesId }
            : undefined,
          mediaIds: input.mediaIds,
          status: 'ANALYZING',
          quality: { ...quality },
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
    });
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
    return this.repo.createFeedback({
      caseId,
      householdId,
      rating: input.rating,
      actualResult: input.actualResult,
      note: input.note,
    });
  }

  private present(
    diagnosisCase: DiagnosisCase & {
      candidates?: DiagnosisCandidate[];
      feedback?: DiagnosisFeedback[];
    },
  ) {
    return {
      caseId: diagnosisCase.id,
      status: diagnosisCase.status,
      subjectDomain: diagnosisCase.subjectDomain,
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

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
