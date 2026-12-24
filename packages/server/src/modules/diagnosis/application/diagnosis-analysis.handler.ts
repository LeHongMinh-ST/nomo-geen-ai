import {
  Inject,
  Injectable,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DiagnosisCase } from '@prisma/client';
import type {
  LlmPort,
  VisionAnalyzerPort,
} from '../../../platform/ai-gateway/domain/ai.ports.js';
import {
  LLM_PORT,
  VISION_ANALYZER_PORT,
} from '../../../platform/ai-gateway/domain/ai.tokens.js';
import { MediaService } from '../../../platform/media-assets/application/media.service.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { OutboxHandlers } from '../../../shared/outbox/outbox-handlers.js';
import { QuotaService } from '../../billing/application/quota.service.js';
import { PestDiseaseService } from '../../knowledge/application/pest-disease.service.js';
import {
  inferSpeciesFromVisionCandidates,
  subjectRefWithInferredSpecies,
} from '../domain/crop-routing.js';
import {
  buildDiagnosisWebSuggestion,
  DISCLAIMER_VERSION,
  type DiagnosisWebSuggestion,
  decideDiagnosisOutcome,
  mapRawCandidates,
  unmatchedPhotoNote,
} from '../domain/diagnosis.js';
import {
  DIAGNOSIS_REPOSITORY,
  type DiagnosisRepository,
} from '../domain/diagnosis.repository.js';
import {
  DIAGNOSIS_SAFETY_READ_PORT,
  type DiagnosisSafetyReadPort,
} from '../domain/diagnosis-safety.port.js';
import { ConfidencePolicyConfigService } from '../infrastructure/confidence-policy.config.js';

export const DIAGNOSIS_REQUESTED_EVENT = 'diagnosis.analysis.requested';

class CaseFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

@Injectable()
export class DiagnosisAnalysisHandler implements OnModuleInit {
  constructor(
    @Inject(DIAGNOSIS_REPOSITORY)
    private readonly repo: DiagnosisRepository,
    private readonly media: MediaService,
    private readonly knowledge: PestDiseaseService,
    @Inject(VISION_ANALYZER_PORT)
    private readonly vision: VisionAnalyzerPort,
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly handlers: OutboxHandlers,
    private readonly confidencePolicy: ConfidencePolicyConfigService,
    @Inject(DIAGNOSIS_SAFETY_READ_PORT)
    private readonly safety: DiagnosisSafetyReadPort,
    @Optional() private readonly quota?: QuotaService,
    @Optional()
    @Inject(LLM_PORT)
    private readonly llm?: LlmPort,
    @Optional() private readonly config?: ConfigService,
  ) {}

  onModuleInit(): void {
    this.handlers.register(DIAGNOSIS_REQUESTED_EVENT, (event) =>
      this.handle(event),
    );
  }

  async handle(event: {
    aggregateId: string;
    householdId: string | null;
    payload: Record<string, unknown>;
  }): Promise<void> {
    const caseId = event.aggregateId;
    const diagnosisCase = await this.repo.findCaseById(caseId);
    if (diagnosisCase?.status !== 'ANALYZING') return;

    try {
      const mediaIds = asStringArray(diagnosisCase.mediaIds);
      const images = [];
      for (const mediaId of mediaIds) {
        const loaded = await this.media.readForHousehold(
          diagnosisCase.householdId,
          mediaId,
        );
        images.push({
          mediaId,
          mime: loaded.asset.mime,
          data: loaded.data,
        });
      }
      const subjectRef = asRecord(diagnosisCase.subjectRef);
      const speciesId =
        typeof subjectRef.speciesId === 'string'
          ? subjectRef.speciesId
          : undefined;
      const allProfiles = await this.knowledge.listApprovedProfiles();
      const domainProfiles = allProfiles.filter(
        (profile) =>
          !profile.domain || profile.domain === diagnosisCase.subjectDomain,
      );
      const profiles = speciesId
        ? domainProfiles.filter((profile) => {
            const ids = asStringArray(profile.speciesIds);
            return ids.length === 0 || ids.includes(speciesId);
          })
        : domainProfiles;
      const vision = await this.vision.analyze(
        {
          images,
          speciesId,
          domain: diagnosisCase.subjectDomain,
          catalog: profiles.map((profile) => {
            const symptomTags = asStringArray(profile.symptomTags);
            return {
              profileId: profile.id,
              label: profile.commonName,
              ...(profile.scientificName
                ? { scientificName: profile.scientificName }
                : {}),
              ...(symptomTags.length > 0 ? { symptomTags } : {}),
            };
          }),
        },
        {
          householdId: diagnosisCase.householdId,
          diagnosisCaseId: caseId,
        },
      );

      if (!vision.providerAvailable) {
        throw new CaseFailure('VISION_PROVIDER_UNAVAILABLE');
      }

      const mapped = mapRawCandidates(vision.candidates, profiles);
      const policy = this.confidencePolicy.policy;
      const safety =
        diagnosisCase.unitId || diagnosisCase.siteId
          ? await this.safety.getHarvestSafety({
              householdId: diagnosisCase.householdId,
              unitId: diagnosisCase.unitId,
              siteId: diagnosisCase.siteId,
            })
          : null;
      const outcome = vision.needsRetake
        ? { status: 'NEEDS_RETAKE' as const, candidates: [] }
        : decideDiagnosisOutcome(mapped, {
            confidencePolicy: policy,
            harvestWindowKnown: safety?.harvestWindowKnown === true,
          });
      const inferredOutOfCatalog =
        outcome.status === 'NEEDS_RETAKE' &&
        !vision.needsRetake &&
        !vision.photoIssue;
      const effectiveIssue =
        vision.photoIssue ??
        (inferredOutOfCatalog ? 'OUT_OF_CATALOG' : undefined);
      const note =
        outcome.status === 'NEEDS_RETAKE' && effectiveIssue
          ? unmatchedPhotoNote(
              { ...vision, photoIssue: effectiveIssue },
              diagnosisCase.subjectDomain,
            )
          : null;
      const webSuggestion =
        outcome.status === 'NEEDS_RETAKE' && effectiveIssue === 'OUT_OF_CATALOG'
          ? await this.searchWebSuggestion(diagnosisCase, images, caseId)
          : null;
      const inferredSpeciesId =
        !speciesId && outcome.status === 'COMPLETED'
          ? inferSpeciesFromVisionCandidates(
              outcome.candidates,
              profiles,
              diagnosisCase.subjectDomain,
            )
          : null;
      const subjectRefUpdate = inferredSpeciesId
        ? subjectRefWithInferredSpecies(
            diagnosisCase.subjectRef,
            inferredSpeciesId,
          )
        : undefined;
      const kbVersion =
        mapped.length > 0
          ? mapped
              .map(
                (item) =>
                  `${item.profile.knowledgeItemId ?? item.profile.id}@${item.profile.knowledgeVersion ?? item.profile.version}`,
              )
              .join('|')
          : 'none';

      await this.prisma.$transaction(async (tx) => {
        await this.repo.completeCase(
          caseId,
          {
            status: outcome.status,
            ...(subjectRefUpdate ? { subjectRef: subjectRefUpdate } : {}),
            ...(note || webSuggestion
              ? {
                  quality: {
                    ...asRecord(diagnosisCase.quality),
                    ...note,
                    ...(webSuggestion ? { webSuggestion } : {}),
                  },
                }
              : {}),
            disclaimerVersion: DISCLAIMER_VERSION,
            modelVersion: vision.modelVersion,
            kbVersion,
            policyVersion: policy.version,
            candidates: outcome.candidates,
          },
          tx,
        );
        if (outcome.status === 'NEEDS_RETAKE') {
          await this.quota?.refund('SCAN', caseId, tx);
        }
        await this.outbox.add(tx, {
          type: 'diagnosis.completed',
          aggregateId: caseId,
          householdId: diagnosisCase.householdId,
          payload: {
            caseId,
            householdId: diagnosisCase.householdId,
            status: outcome.status,
            topCandidate: outcome.candidates[0]?.label ?? null,
            candidateCount: outcome.candidates.length,
            photoIssue: note?.issue ?? null,
            subjectDomain: diagnosisCase.subjectDomain,
          },
        });
      });
    } catch (error) {
      const code =
        error instanceof CaseFailure
          ? error.code
          : error instanceof DomainError
            ? error.code
            : 'DIAGNOSIS_ANALYSIS_FAILED';
      // Status and refund commit together; a refund failure leaves the case
      // ANALYZING so the outbox can retry the event.
      await this.prisma.$transaction(async (tx) => {
        await this.repo.setStatus(caseId, 'FAILED', code, tx);
        await this.quota?.refund('SCAN', caseId, tx);
      });
    }
  }

  private webSearchEnabled(): boolean {
    const raw =
      this.config?.get<string | boolean>('DIAGNOSIS_WEB_SEARCH_ENABLED') ??
      process.env.DIAGNOSIS_WEB_SEARCH_ENABLED;
    return (
      raw === true ||
      (typeof raw === 'string' &&
        ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase()))
    );
  }

  private async searchWebSuggestion(
    diagnosisCase: DiagnosisCase,
    images: Array<{ mediaId: string; mime: string; data: Buffer }>,
    caseId: string,
  ): Promise<DiagnosisWebSuggestion | null> {
    if (!this.webSearchEnabled() || !this.llm?.webImageSearch) return null;
    try {
      const result = await this.llm.webImageSearch(
        { images },
        {
          householdId: diagnosisCase.householdId,
          diagnosisCaseId: caseId,
        },
      );
      return buildDiagnosisWebSuggestion(result);
    } catch {
      // Web suggestion is optional; an error, timeout or daily cap must not
      // turn a readable photo into FAILED.
      return null;
    }
  }
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
