import { ConfigService } from '@nestjs/config';
import type { DiagnosisCase, PestDiseaseProfile } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type {
  LlmPort,
  VisionAnalyzerPort,
} from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type { MediaService } from '../../../../platform/media-assets/application/media.service.js';
import type { QuotaService } from '../../../billing/application/quota.service.js';
import type { PestDiseaseService } from '../../../knowledge/application/pest-disease.service.js';
import { DEFAULT_CONFIDENCE_POLICY } from '../../domain/diagnosis.js';
import type { DiagnosisRepository } from '../../domain/diagnosis.repository.js';
import type { DiagnosisSafetyReadPort } from '../../domain/diagnosis-safety.port.js';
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

const chemicalProfile = {
  id: 'profile-1',
  version: 2,
  commonName: 'Sâu tơ',
  severity: 'MEDIUM',
  ipmSteps: [
    {
      order: 1,
      kind: 'CHEMICAL',
      safety: {
        dosage: 'Theo nhãn',
        safeReentryHours: 24,
        preHarvestDays: 7,
      },
    },
  ],
} as unknown as PestDiseaseProfile;

function makeHarness(
  visionResult: Awaited<ReturnType<VisionAnalyzerPort['analyze']>>,
  options: {
    caseRecord?: DiagnosisCase;
    profileRecord?: PestDiseaseProfile;
    profiles?: PestDiseaseProfile[];
    safetyResult?: {
      harvestWindowKnown: boolean;
      verdict: 'A' | 'B' | 'C';
      dataCompleteness: number;
      policyVersion: string;
    };
    webSearchEnabled?: boolean;
    llm?: Pick<LlmPort, 'webImageSearch'>;
    quota?: Pick<QuotaService, 'refund'>;
  } = {},
) {
  const caseRecord = options.caseRecord ?? diagnosisCase;
  const profileRecord = options.profileRecord ?? profile;
  const repo = {
    findCaseById: vi.fn().mockResolvedValue(caseRecord),
    completeCase: vi.fn().mockResolvedValue(caseRecord),
    setStatus: vi.fn().mockResolvedValue(caseRecord),
  } as unknown as DiagnosisRepository;
  const media = {
    readForHousehold: vi.fn().mockResolvedValue({
      asset: { mime: 'image/jpeg' },
      data: Buffer.from([1, 2, 3]),
    }),
  } as unknown as MediaService;
  const knowledge = {
    listApprovedProfiles: vi
      .fn()
      .mockResolvedValue(options.profiles ?? [profileRecord]),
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
  const safety = {
    getHarvestSafety: vi.fn().mockResolvedValue(
      options.safetyResult ?? {
        harvestWindowKnown: false,
        verdict: 'B',
        dataCompleteness: 0,
        policyVersion: 'safety.test.v1',
      },
    ),
  } as unknown as DiagnosisSafetyReadPort;
  const handler = new DiagnosisAnalysisHandler(
    repo,
    media,
    knowledge,
    vision,
    prisma,
    outbox,
    handlers,
    confidencePolicy,
    safety,
    options.quota as never,
    options.llm as never,
    new ConfigService({
      DIAGNOSIS_WEB_SEARCH_ENABLED: options.webSearchEnabled ? 'true' : 'false',
    }),
  );
  return {
    handler,
    repo,
    vision,
    safety,
    prisma,
    quota: options.quota,
    llm: options.llm,
  };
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

  it('passes scientific name and symptom criteria to vision catalog', async () => {
    const richProfile = {
      ...profile,
      scientificName: 'Plutella xylostella',
      symptomTags: ['lỗ trên lá', 'phân sâu'],
    } as unknown as PestDiseaseProfile;
    const { handler, vision } = makeHarness(
      {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        retakeReason: 'Ngoài danh mục',
        modelVersion: 'vision-v1',
        promptVersion: 'vision.v3',
      },
      { profileRecord: richProfile },
    );

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(vision.analyze).toHaveBeenCalledWith(
      expect.objectContaining({
        catalog: [
          {
            profileId: richProfile.id,
            label: 'Sâu tơ',
            scientificName: 'Plutella xylostella',
            symptomTags: ['lỗ trên lá', 'phân sâu'],
          },
        ],
      }),
      { householdId: 'household-1', diagnosisCaseId: 'case-1' },
    );
  });

  it('uses real SafetyDecision read port to allow chemical guidance only when harvest window is safe', async () => {
    const linkedCase = {
      ...diagnosisCase,
      unitId: 'unit-1',
      siteId: 'site-1',
    } as unknown as DiagnosisCase;
    const visionResult = {
      candidates: [
        {
          profileId: chemicalProfile.id,
          label: chemicalProfile.commonName,
          confidence: 0.9,
          observedSymptoms: ['lỗ trên lá'],
        },
      ],
      providerAvailable: true,
      modelVersion: 'vision-v1',
      promptVersion: 'vision.v2',
    };
    const safeHarness = makeHarness(visionResult, {
      caseRecord: linkedCase,
      profileRecord: chemicalProfile,
      safetyResult: {
        harvestWindowKnown: true,
        verdict: 'A',
        dataCompleteness: 100,
        policyVersion: 'safety.test.v1',
      },
    });

    await safeHarness.handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(safeHarness.safety.getHarvestSafety).toHaveBeenCalledWith({
      householdId: 'household-1',
      unitId: 'unit-1',
      siteId: 'site-1',
    });
    expect(safeHarness.repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        candidates: [
          expect.objectContaining({
            profileId: chemicalProfile.id,
            chemicalAllowed: true,
          }),
        ],
      }),
      expect.anything(),
    );

    const unsafeHarness = makeHarness(visionResult, {
      caseRecord: linkedCase,
      profileRecord: chemicalProfile,
      safetyResult: {
        harvestWindowKnown: false,
        verdict: 'C',
        dataCompleteness: 100,
        policyVersion: 'safety.test.v1',
      },
    });

    await unsafeHarness.handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(unsafeHarness.repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        candidates: [
          expect.objectContaining({
            profileId: chemicalProfile.id,
            chemicalAllowed: false,
          }),
        ],
      }),
      expect.anything(),
    );
  });

  it('filters vision catalog by case domain and passes domain/species context', async () => {
    const cropProfile = {
      ...profile,
      id: 'crop-profile',
      domain: 'CROP',
      commonName: 'Sâu tơ',
    } as unknown as PestDiseaseProfile;
    const livestockProfile = {
      ...profile,
      id: 'livestock-profile',
      domain: 'LIVESTOCK',
      commonName: 'Bệnh Newcastle',
      speciesIds: ['LIVESTOCK_CHICKEN'],
    } as unknown as PestDiseaseProfile;
    const livestockCase = {
      ...diagnosisCase,
      subjectDomain: 'LIVESTOCK',
      subjectRef: { speciesId: 'LIVESTOCK_CHICKEN' },
    } as unknown as DiagnosisCase;
    const { handler, vision, repo } = makeHarness(
      {
        candidates: [
          {
            profileId: 'livestock-profile',
            label: 'Bệnh Newcastle',
            confidence: 0.88,
            observedSymptoms: ['vẹo cổ'],
          },
        ],
        providerAvailable: true,
        modelVersion: 'vision-v1',
        promptVersion: 'vision.v2',
      },
      {
        caseRecord: livestockCase,
        profiles: [cropProfile, livestockProfile],
      },
    );

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(vision.analyze).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: 'LIVESTOCK',
        speciesId: 'LIVESTOCK_CHICKEN',
        catalog: [{ profileId: 'livestock-profile', label: 'Bệnh Newcastle' }],
      }),
      { householdId: 'household-1', diagnosisCaseId: 'case-1' },
    );
    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'COMPLETED',
        candidates: [
          expect.objectContaining({
            profileId: 'livestock-profile',
            label: 'Bệnh Newcastle',
          }),
        ],
      }),
      expect.anything(),
    );
  });

  it('infers species from the top approved vision profile when crop context is unresolved', async () => {
    const unresolvedCase = {
      ...diagnosisCase,
      subjectDomain: 'CROP',
      subjectRef: { cropRouting: { source: 'UNRESOLVED' } },
    } as unknown as DiagnosisCase;
    const riceProfile = {
      ...profile,
      id: 'rice-profile',
      domain: 'CROP',
      commonName: 'Bệnh đạo ôn lúa',
      speciesIds: ['CROP_RICE'],
    } as unknown as PestDiseaseProfile;
    const { handler, vision, repo } = makeHarness(
      {
        candidates: [
          {
            profileId: riceProfile.id,
            label: riceProfile.commonName,
            confidence: 0.92,
            observedSymptoms: ['vết bệnh hình thoi'],
          },
        ],
        providerAvailable: true,
        modelVersion: 'onnx-rice-v1',
        promptVersion: 'onnx-vision.v1',
      },
      {
        caseRecord: unresolvedCase,
        profiles: [riceProfile],
      },
    );

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(vision.analyze).toHaveBeenCalledWith(
      expect.objectContaining({
        speciesId: undefined,
        catalog: [
          {
            profileId: riceProfile.id,
            label: 'Bệnh đạo ôn lúa',
          },
        ],
      }),
      { householdId: 'household-1', diagnosisCaseId: 'case-1' },
    );
    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'COMPLETED',
        subjectRef: {
          cropRouting: {
            source: 'VISION',
            inferredSpeciesId: 'CROP_RICE',
          },
        },
      }),
      expect.anything(),
    );
  });

  it('does not infer species when the winning profile matches multiple crops', async () => {
    const multiCropCase = {
      ...diagnosisCase,
      subjectDomain: 'CROP',
      subjectRef: { cropRouting: { source: 'UNRESOLVED' } },
    } as unknown as DiagnosisCase;
    const multiCropProfile = {
      ...profile,
      id: 'multi-crop-profile',
      domain: 'CROP',
      commonName: 'Bệnh héo xanh',
      speciesIds: ['CROP_TOMATO', 'CROP_POTATO'],
    } as unknown as PestDiseaseProfile;
    const { handler, repo } = makeHarness(
      {
        candidates: [
          {
            profileId: multiCropProfile.id,
            label: multiCropProfile.commonName,
            confidence: 0.9,
          },
        ],
        providerAvailable: true,
        modelVersion: 'vision-v1',
        promptVersion: 'vision.v2',
      },
      {
        caseRecord: multiCropCase,
        profiles: [multiCropProfile],
      },
    );

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    const input = vi.mocked(repo.completeCase).mock.calls[0]?.[1];
    expect(input).toBeDefined();
    expect(input).not.toHaveProperty('subjectRef');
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

  it('stores why no approved profile matched, without chemical advice', async () => {
    const { handler, repo } = makeHarness(
      {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        photoIssue: 'OUT_OF_CATALOG',
        observation: {
          seen: 'Lá trầu bà cháy mép nâu, viền vàng.',
          possibleCauses: [
            'Thiếu nước',
            'Phun Mancozeb 20 g cho 10 lít',
            'Cháy nắng',
          ],
        },
        modelVersion: 'vision-v1',
        promptVersion: 'vision.v4',
      },
      {
        caseRecord: {
          ...diagnosisCase,
          quality: { score: 0.85, acceptable: true, flags: [] },
        } as unknown as DiagnosisCase,
      },
    );

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    const input = vi.mocked(repo.completeCase).mock.calls[0]?.[1];
    expect(input).toMatchObject({
      status: 'NEEDS_RETAKE',
      candidates: [],
      quality: {
        score: 0.85,
        issue: 'OUT_OF_CATALOG',
        retakeGuidance: expect.stringContaining('Ảnh rõ rồi'),
        observation: {
          seen: 'Lá trầu bà cháy mép nâu, viền vàng.',
          possibleCauses: ['Thiếu nước', 'Cháy nắng'],
        },
      },
    });
  });

  it('adds a sanitized web suggestion outside the transaction and still refunds the scan', async () => {
    const webImageSearch = vi.fn(async () => ({
      text: 'Có thể là cây cà chua. Phun Ridomil 20 ml cho cây. Chắc chắn 90%. Chưa thấy dấu hiệu bệnh rõ trong ảnh.',
      citations: [{ title: 'Nguồn tin', url: 'https://example.com/ca-chua' }],
      modelVersion: 'deepseek-flash',
      promptVersion: 'vision-web-search.v1',
    }));
    const refund = vi.fn(async () => undefined);
    const { handler, repo, llm, quota, prisma } = makeHarness(
      {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        photoIssue: 'OUT_OF_CATALOG',
        modelVersion: 'vision-v1',
        promptVersion: 'vision.v4',
      },
      {
        webSearchEnabled: true,
        llm: { webImageSearch },
        quota: { refund },
      },
    );

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(llm?.webImageSearch).toHaveBeenCalledWith(
      {
        images: [
          {
            mediaId: 'media-1',
            mime: 'image/jpeg',
            data: expect.any(Buffer),
          },
        ],
      },
      { householdId: 'household-1', diagnosisCaseId: 'case-1' },
    );
    const webOrder = llm?.webImageSearch
      ? vi.mocked(llm.webImageSearch).mock.invocationCallOrder[0]
      : undefined;
    const transactionOrder = vi.mocked(prisma.$transaction).mock
      .invocationCallOrder[0];
    expect(webOrder).toBeDefined();
    expect(transactionOrder).toBeDefined();
    expect(webOrder ?? 0).toBeLessThan(transactionOrder ?? 0);
    expect(refund).toHaveBeenCalledWith('SCAN', 'case-1', expect.anything());
    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'NEEDS_RETAKE',
        candidates: [],
        quality: expect.objectContaining({
          issue: 'OUT_OF_CATALOG',
          webSuggestion: {
            text: 'Có thể là cây cà chua. Chưa thấy dấu hiệu bệnh rõ trong ảnh.',
            citations: [
              { title: 'Nguồn tin', url: 'https://example.com/ca-chua' },
            ],
          },
        }),
      }),
      expect.anything(),
    );
    expect(
      JSON.stringify(vi.mocked(repo.completeCase).mock.calls[0]?.[1]),
    ).not.toContain('Phun Ridomil');
    expect(quota?.refund).toHaveBeenCalled();
  });

  it.each([
    ['NOT_SUBJECT', 'NOT_SUBJECT', true],
    ['UNCLEAR', 'UNCLEAR', true],
    ['COMPLETED', undefined, false],
  ] as const)(
    'does not call web search for %s',
    async (_label, photoIssue, needsRetake) => {
      const webImageSearch = vi.fn(async () => ({
        text: 'Không được dùng.',
        citations: [{ title: 'Nguồn', url: 'https://example.com/a' }],
        modelVersion: 'deepseek-flash',
        promptVersion: 'vision-web-search.v1',
      }));
      const { handler } = makeHarness(
        {
          candidates:
            _label === 'COMPLETED'
              ? [
                  {
                    profileId: profile.id,
                    label: profile.commonName,
                    confidence: 0.9,
                  },
                ]
              : [],
          providerAvailable: true,
          needsRetake,
          ...(photoIssue ? { photoIssue } : {}),
          modelVersion: 'vision-v1',
          promptVersion: 'vision.v4',
        },
        {
          webSearchEnabled: true,
          llm: { webImageSearch },
        },
      );
      await handler.handle({
        aggregateId: 'case-1',
        householdId: 'household-1',
        payload: {},
      });
      expect(webImageSearch).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'low confidence',
      {
        profileId: profile.id,
        label: profile.commonName,
        confidence: 0.2,
      },
    ],
    [
      'unmatched profileId',
      {
        profileId: 'profile-missing',
        label: 'Bệnh ngoài danh mục',
        confidence: 0.95,
      },
    ],
  ])(
    'treats %s as OUT_OF_CATALOG and searches the web',
    async (_label, candidate) => {
      const webImageSearch = vi.fn(async () => ({
        text: 'Có thể là cây cà chua. Chưa thấy dấu hiệu bệnh rõ trong ảnh.',
        citations: [{ title: 'Nguồn', url: 'https://example.com/a' }],
        modelVersion: 'deepseek-flash',
        promptVersion: 'vision-web-search.v1',
      }));
      const { handler, repo } = makeHarness(
        {
          candidates: [candidate],
          providerAvailable: true,
          needsRetake: false,
          modelVersion: 'vision-v1',
          promptVersion: 'vision.v4',
        },
        { webSearchEnabled: true, llm: { webImageSearch } },
      );
      await handler.handle({
        aggregateId: 'case-1',
        householdId: 'household-1',
        payload: {},
      });
      expect(webImageSearch).toHaveBeenCalledOnce();
      expect(repo.completeCase).toHaveBeenCalledWith(
        'case-1',
        expect.objectContaining({
          status: 'NEEDS_RETAKE',
          candidates: [],
          quality: expect.objectContaining({
            issue: 'OUT_OF_CATALOG',
            webSuggestion: expect.objectContaining({
              text: 'Có thể là cây cà chua. Chưa thấy dấu hiệu bệnh rõ trong ảnh.',
            }),
          }),
        }),
        expect.anything(),
      );
    },
  );

  it('ignores web errors and missing citations without failing the case', async () => {
    const errorLlm = {
      webImageSearch: vi.fn(async () => {
        throw new Error('web down');
      }),
    };
    const first = makeHarness(
      {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        photoIssue: 'OUT_OF_CATALOG',
        modelVersion: 'vision-v1',
        promptVersion: 'vision.v4',
      },
      { webSearchEnabled: true, llm: errorLlm },
    );
    await first.handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });
    expect(errorLlm.webImageSearch).toHaveBeenCalledOnce();
    expect(first.repo.setStatus).not.toHaveBeenCalled();
    expect(first.repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({ status: 'NEEDS_RETAKE', candidates: [] }),
      expect.anything(),
    );

    const noCitationLlm = {
      webImageSearch: vi.fn(async () => ({
        text: 'Có thể là cây cà chua.',
        citations: [],
        modelVersion: 'deepseek-flash',
        promptVersion: 'vision-web-search.v1',
      })),
    };
    const second = makeHarness(
      {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        photoIssue: 'OUT_OF_CATALOG',
        modelVersion: 'vision-v1',
        promptVersion: 'vision.v4',
      },
      { webSearchEnabled: true, llm: noCitationLlm },
    );
    await second.handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });
    expect(second.repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({ status: 'NEEDS_RETAKE', candidates: [] }),
      expect.anything(),
    );
    expect(
      vi.mocked(second.repo.completeCase).mock.calls[0]?.[1],
    ).not.toHaveProperty('quality.webSuggestion');
  });

  it('does not call web search while the feature flag is off', async () => {
    const webImageSearch = vi.fn(async () => ({
      text: 'Không được dùng.',
      citations: [{ title: 'Nguồn', url: 'https://example.com/a' }],
      modelVersion: 'deepseek-flash',
      promptVersion: 'vision-web-search.v1',
    }));
    const { handler } = makeHarness(
      {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        photoIssue: 'OUT_OF_CATALOG',
        modelVersion: 'vision-v1',
        promptVersion: 'vision.v4',
      },
      { webSearchEnabled: false, llm: { webImageSearch } },
    );
    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });
    expect(webImageSearch).not.toHaveBeenCalled();
  });
});
