import { ConfigService } from '@nestjs/config';
import type { DiagnosisCase, PestDiseaseProfile } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiCallLogService } from '../../../../platform/ai-gateway/application/ai-call-log.service.js';
import { AiGatewayService } from '../../../../platform/ai-gateway/application/ai-gateway.service.js';
import { ModelRouterService } from '../../../../platform/ai-gateway/application/model-router.service.js';
import { ProviderRegistry } from '../../../../platform/ai-gateway/application/provider-registry.service.js';
import type { ProviderAdapter } from '../../../../platform/ai-gateway/domain/ai-provider.adapter.js';
import type { ProviderProfile } from '../../../../platform/ai-gateway/domain/ai-routing.types.js';
import { AiRoutingConfigService } from '../../../../platform/ai-gateway/infrastructure/config/ai-routing.config.js';
import { parseAiRoutingConfig } from '../../../../platform/ai-gateway/infrastructure/config/ai-routing.schema.js';
import type { MediaService } from '../../../../platform/media-assets/application/media.service.js';
import { serviceUnavailable } from '../../../../shared/errors/domain-error.js';
import type { PestDiseaseService } from '../../../knowledge/application/pest-disease.service.js';
import type { DiagnosisRepository } from '../../domain/diagnosis.repository.js';
import type { DiagnosisSafetyReadPort } from '../../domain/diagnosis-safety.port.js';
import { ConfidencePolicyConfigService } from '../../infrastructure/confidence-policy.config.js';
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

const visionRoutingEnv = {
  AI_BASE_URL: 'https://text.example.test/v1',
  AI_API_KEY: 'text-key',
  AI_VISION_BASE_URL: 'https://vision.example.test/v1',
  AI_VISION_API_KEY: 'vision-key',
  CONFIDENCE_POLICY_JSON: JSON.stringify({
    version: 'confidence.test.v2',
    high: 0.9,
    medium: 0.5,
  }),
  AI_ROUTING_JSON: JSON.stringify({
    providers: [
      {
        id: 'deepseek-text',
        kind: 'openai-compatible',
        baseUrlEnv: 'AI_BASE_URL',
        apiKeyEnv: 'AI_API_KEY',
        model: 'deepseek-chat',
        capabilities: ['llm.answer', 'intent.extract'],
        limits: { timeoutMs: 5_000 },
      },
      {
        id: 'vision-main',
        kind: 'openai-compatible',
        baseUrlEnv: 'AI_VISION_BASE_URL',
        apiKeyEnv: 'AI_VISION_API_KEY',
        model: 'gpt-4o-mini',
        visionModel: 'gpt-4o-mini',
        capabilities: ['vision.analyze'],
        limits: { timeoutMs: 5_000 },
      },
    ],
    routes: {
      'diagnosis.vision': { primary: 'vision-main' },
    },
  }),
};

function visionResponse(confidence: number) {
  return new Response(
    JSON.stringify({
      model: 'gpt-4o-mini',
      choices: [
        {
          message: {
            content: JSON.stringify({
              candidates: [
                {
                  profileId: profile.id,
                  label: profile.commonName,
                  confidence,
                  observedSymptoms: ['lỗ trên lá'],
                },
              ],
              needsRetake: false,
            }),
          },
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function makeGatewayAndPolicy(configValues: Record<string, unknown>) {
  const config = new ConfigService(configValues);
  const routing = new AiRoutingConfigService(config);
  const registry = new ProviderRegistry(config, routing);
  const callLogs = {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AiCallLogService;
  const router = new ModelRouterService(registry, callLogs, routing);
  const gateway = new AiGatewayService(router);
  const policy = new ConfidencePolicyConfigService(config);
  return { gateway, policy, callLogs, registry };
}

function makeHandler(
  gateway: AiGatewayService,
  policy: ConfidencePolicyConfigService,
) {
  const repo = {
    findCaseById: vi.fn().mockResolvedValue(diagnosisCase),
    completeCase: vi.fn().mockResolvedValue(diagnosisCase),
    setStatus: vi.fn().mockResolvedValue(diagnosisCase),
  } as unknown as DiagnosisRepository;
  const media = {
    readForHousehold: vi.fn().mockResolvedValue({
      asset: { mime: 'image/jpeg' },
      data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    }),
  } as unknown as MediaService;
  const knowledge = {
    listApprovedProfiles: vi.fn().mockResolvedValue([profile]),
  } as unknown as PestDiseaseService;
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
  const safety = {
    getHarvestSafety: vi.fn().mockResolvedValue({
      harvestWindowKnown: false,
      verdict: 'B',
      dataCompleteness: 0,
      policyVersion: 'safety.test.v1',
    }),
  } as unknown as DiagnosisSafetyReadPort;
  const handler = new DiagnosisAnalysisHandler(
    repo,
    media,
    knowledge,
    gateway,
    prisma,
    outbox,
    handlers,
    policy,
    safety,
  );
  return { handler, repo, outbox, tx };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Vision provider routing via AI_ROUTING_JSON', () => {
  it('routes diagnosis.vision to configured vision provider without domain changes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(visionResponse(0.6));
    vi.stubGlobal('fetch', fetchMock);
    const { gateway, policy, callLogs, registry } =
      makeGatewayAndPolicy(visionRoutingEnv);
    const { handler, repo } = makeHandler(gateway, policy);

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(registry.get('deepseek-text')?.profile.capabilities).not.toContain(
      'vision.analyze',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://vision.example.test/v1/chat/completions',
    );
    const requestBody = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as { model: string; messages: unknown[] };
    expect(requestBody.model).toBe('gpt-4o-mini');
    expect(JSON.stringify(requestBody.messages)).toContain(
      'data:image/jpeg;base64,',
    );
    expect(JSON.stringify(requestBody.messages)).toContain(profile.id);
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        useCase: 'diagnosis.vision',
        provider: 'vision-main',
        model: 'gpt-4o-mini',
        status: 'SUCCESS',
        inputTokens: 100,
        outputTokens: 20,
      }),
    );
    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'COMPLETED',
        policyVersion: 'confidence.test.v2',
        modelVersion: 'gpt-4o-mini',
        candidates: [
          expect.objectContaining({
            profileId: profile.id,
            confidence: 0.6,
            chemicalAllowed: false,
          }),
        ],
      }),
      expect.anything(),
    );
  });

  it('applies versioned ConfidencePolicy thresholds from config', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(visionResponse(0.48)));
    const { gateway, policy } = makeGatewayAndPolicy(visionRoutingEnv);
    const { handler, repo } = makeHandler(gateway, policy);

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'NEEDS_RETAKE',
        policyVersion: 'confidence.test.v2',
        candidates: [],
      }),
      expect.anything(),
    );
  });

  it('fails closed with 5xx and no fake diagnosis when vision provider is down', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);
    const { gateway, policy, callLogs } =
      makeGatewayAndPolicy(visionRoutingEnv);
    const { handler, repo, outbox } = makeHandler(gateway, policy);

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(repo.completeCase).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
    expect(repo.setStatus).toHaveBeenCalledWith(
      'case-1',
      'FAILED',
      'AI_PROVIDER_UNAVAILABLE',
      expect.anything(),
    );
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        useCase: 'diagnosis.vision',
        provider: 'vision-main',
        status: 'FAILED',
        errorCode: 'AI_PROVIDER_UNAVAILABLE',
      }),
    );
    expect(callLogs.record).not.toHaveBeenCalledWith(
      expect.objectContaining({ status: 'SUCCESS' }),
    );
  });

  it('keeps local vision as dev primary only and never returns fake candidates', async () => {
    const { gateway, policy, callLogs } = makeGatewayAndPolicy({
      AI_PROVIDER: 'local',
    });
    const { handler, repo, outbox } = makeHandler(gateway, policy);

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(repo.completeCase).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
    expect(repo.setStatus).toHaveBeenCalledWith(
      'case-1',
      'FAILED',
      'VISION_PROVIDER_UNAVAILABLE',
      expect.anything(),
    );
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        useCase: 'diagnosis.vision',
        provider: 'primary',
        status: 'SUCCESS',
      }),
    );
  });

  it('rejects local providers in diagnosis.vision fallback configuration', () => {
    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'vision-real',
            kind: 'openai-compatible',
            model: 'gpt-4o-mini',
            capabilities: ['vision.analyze'],
          },
          {
            id: 'local-dev',
            kind: 'local',
            model: 'local-vision-v1',
            capabilities: ['vision.analyze'],
          },
        ],
        routes: {
          'diagnosis.vision': {
            primary: 'vision-real',
            fallback: ['local-dev'],
          },
        },
      }),
    ).toThrow(/fallback sang provider local/);
  });

  it('router skips local fallback for diagnosis.vision even if schema is bypassed', async () => {
    const visionProfile: ProviderProfile = {
      id: 'vision-real',
      kind: 'openai-compatible',
      model: 'gpt-4o-mini',
      capabilities: ['vision.analyze'],
    };
    const localProfile: ProviderProfile = {
      id: 'local-dev',
      kind: 'local',
      model: 'local-vision-v1',
      capabilities: ['vision.analyze'],
    };
    const localAnalyze = vi.fn().mockResolvedValue({
      candidates: [{ label: 'Sâu tơ', confidence: 0.99 }],
      providerAvailable: true,
      modelVersion: 'local-vision-v1',
      promptVersion: 'local-vision.v1',
    });
    const adapters = new Map<string, ProviderAdapter>([
      [
        'vision-real',
        {
          analyze: vi
            .fn()
            .mockRejectedValue(
              serviceUnavailable('AI_PROVIDER_FAILED', 'down'),
            ),
        },
      ],
      ['local-dev', { analyze: localAnalyze }],
    ]);
    const registry = {
      get: vi.fn((id: string) => {
        if (id === 'vision-real') {
          return { profile: visionProfile, adapter: adapters.get(id) };
        }
        if (id === 'local-dev') {
          return { profile: localProfile, adapter: adapters.get(id) };
        }
        return undefined;
      }),
    } as unknown as ProviderRegistry;
    const routingConfig = {
      routing: {
        providers: [visionProfile, localProfile],
        routes: {
          'diagnosis.vision': {
            primary: 'vision-real',
            fallback: ['local-dev'],
          },
        },
      },
    } as unknown as AiRoutingConfigService;
    const callLogs = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AiCallLogService;
    const router = new ModelRouterService(registry, callLogs, routingConfig);

    await expect(
      router.execute({
        useCase: 'diagnosis.vision',
        invoke: (adapter) => {
          if (!adapter.analyze) throw new Error('missing analyze');
          return adapter.analyze({
            images: [
              {
                mediaId: 'media-1',
                mime: 'image/jpeg',
                data: Buffer.from([1, 2, 3]),
              },
            ],
          });
        },
        metaOf: (result) => ({
          modelVersion: result.modelVersion,
          promptVersion: result.promptVersion,
        }),
      }),
    ).rejects.toMatchObject({ httpStatus: 503 });
    expect(localAnalyze).not.toHaveBeenCalled();
  });
});
