import type { DiagnosisCase, PestDiseaseProfile } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { VisionAnalyzerPort } from '../../../ai-gateway/domain/ai.ports.js';
import type { PestDiseaseService } from '../../../knowledge/application/pest-disease.service.js';
import type { MediaService } from '../../../media-assets/application/media.service.js';
import { DEFAULT_CONFIDENCE_POLICY } from '../../domain/diagnosis.js';
import type { DiagnosisRepository } from '../../domain/diagnosis.repository.js';
import { DiagnosisAnalysisHandler } from '../diagnosis-analysis.handler.js';

const profile = {
  id: 'profile-1',
  version: 2,
  commonName: 'Sâu tơ',
  severity: 'MEDIUM',
  ipmSteps: [{ order: 1, kind: 'MANUAL', instruction: 'Bắt sâu thủ công' }],
} as unknown as PestDiseaseProfile;

const diagnosisCase = {
  id: 'case-1',
  householdId: 'household-1',
  status: 'ANALYZING',
  mediaIds: ['media-1'],
  subjectRef: { speciesId: 'CROP_CABBAGE_SWEET' },
} as unknown as DiagnosisCase;

function makeHarness(
  visionResult: Awaited<ReturnType<VisionAnalyzerPort['analyze']>>,
) {
  const repo = {
    findCaseById: vi.fn().mockResolvedValue(diagnosisCase),
    completeCase: vi.fn().mockResolvedValue(diagnosisCase),
    setStatus: vi.fn().mockResolvedValue(diagnosisCase),
  } as unknown as DiagnosisRepository;
  const media = {
    readForHousehold: vi.fn().mockResolvedValue({
      asset: { mime: 'image/jpeg' },
      data: Buffer.from([1, 2, 3]),
    }),
  } as unknown as MediaService;
  const knowledge = {
    listApprovedProfiles: vi.fn().mockResolvedValue([profile]),
  } as unknown as PestDiseaseService;
  const vision = {
    analyze: vi.fn().mockResolvedValue(visionResult),
  } as unknown as VisionAnalyzerPort;
  const tx = {};
  const prisma = {
    $transaction: vi.fn(
      async (callback: (client: unknown) => Promise<unknown>) => callback(tx),
    ),
  } as unknown as ConstructorParameters<typeof DiagnosisAnalysisHandler>[4];
  const outbox = {
    add: vi.fn().mockResolvedValue(undefined),
  } as unknown as ConstructorParameters<typeof DiagnosisAnalysisHandler>[5];
  const handlers = {
    register: vi.fn(),
  } as unknown as ConstructorParameters<typeof DiagnosisAnalysisHandler>[6];
  const confidencePolicy = {
    policy: DEFAULT_CONFIDENCE_POLICY,
  } as unknown as ConstructorParameters<typeof DiagnosisAnalysisHandler>[7];
  const handler = new DiagnosisAnalysisHandler(
    repo,
    media,
    knowledge,
    vision,
    prisma,
    outbox,
    handlers,
    confidencePolicy,
  );
  return { handler, repo, vision };
}

describe('DiagnosisAnalysisHandler', () => {
  it('passes approved catalog to vision and maps only approved profiles', async () => {
    const { handler, repo, vision } = makeHarness({
      candidates: [
        {
          profileId: profile.id,
          label: 'Sâu tơ',
          confidence: 0.9,
          observedSymptoms: ['lỗ trên lá'],
        },
        { label: 'Bệnh ngoài catalog', confidence: 0.99 },
        { label: 'Không rõ', confidence: 0.2 },
      ],
      providerAvailable: true,
      modelVersion: 'vision-v1',
      promptVersion: 'vision.v2',
    });

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(vision.analyze).toHaveBeenCalledWith(
      expect.objectContaining({
        catalog: [{ profileId: profile.id, label: 'Sâu tơ' }],
        speciesId: 'CROP_CABBAGE_SWEET',
      }),
      { householdId: 'household-1', diagnosisCaseId: 'case-1' },
    );
    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'COMPLETED',
        modelVersion: 'vision-v1',
        policyVersion: expect.any(String),
        candidates: [
          expect.objectContaining({
            profileId: profile.id,
            chemicalAllowed: false,
          }),
        ],
      }),
      expect.anything(),
    );
  });

  it('records NEEDS_RETAKE when vision asks for another photo', async () => {
    const { handler, repo } = makeHarness({
      candidates: [],
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'Ảnh quá mờ',
      modelVersion: 'vision-v1',
      promptVersion: 'vision.v2',
    });

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'NEEDS_RETAKE',
        candidates: [],
      }),
      expect.anything(),
    );
  });
});
