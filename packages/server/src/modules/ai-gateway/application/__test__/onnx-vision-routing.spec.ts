import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { serviceUnavailable } from '../../../../shared/errors/domain-error.js';
import type { ProviderAdapter } from '../../domain/ai-provider.adapter.js';
import type {
  ProviderProfile,
  RouteConfig,
} from '../../domain/ai-routing.types.js';
import {
  createOnnxFixture,
  createTestPng,
  type OnnxFixture,
} from '../../infrastructure/__test__/onnx-test-fixture.js';
import { AiRoutingConfigService } from '../../infrastructure/config/ai-routing.config.js';
import type { AiCallLogService } from '../ai-call-log.service.js';
import { AiGatewayService } from '../ai-gateway.service.js';
import { ModelRouterService } from '../model-router.service.js';
import { ProviderRegistry } from '../provider-registry.service.js';

const onnxProfile: ProviderProfile = {
  id: 'onnx-vision',
  kind: 'onnx',
  model: 'onnx-effnet-v1',
  modelPathEnv: 'ONNX_MODEL_PATH',
  labelsPathEnv: 'ONNX_LABELS_PATH',
  modelChecksumSha256: 'a'.repeat(64),
  capabilities: ['vision.analyze'],
  limits: { timeoutMs: 1_000 },
};

const cloudProfile: ProviderProfile = {
  id: 'cloud-vision',
  kind: 'openai-compatible',
  model: 'gpt-4o-mini',
  visionModel: 'gpt-4o-mini',
  capabilities: ['vision.analyze'],
  limits: { timeoutMs: 1_000 },
};

const localProfile: ProviderProfile = {
  id: 'local-dev',
  kind: 'local',
  model: 'local-vision-v1',
  capabilities: ['vision.analyze'],
};

let pngImage: Buffer;
const fixtures: OnnxFixture[] = [];

beforeAll(async () => {
  pngImage = await createTestPng(64, 64);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const fixture of fixtures) fixture.cleanup();
  fixtures.length = 0;
});

function visionInput() {
  return {
    images: [{ mediaId: 'media-1', mime: 'image/png', data: pngImage }],
    speciesId: 'CROP_CABBAGE_SWEET',
    domain: 'CROP' as const,
    catalog: [{ profileId: 'profile-1', label: 'Sâu tơ' }],
  };
}

function visionResult(modelVersion: string) {
  return {
    candidates: [
      {
        profileId: 'profile-1',
        label: 'Sâu tơ',
        confidence: 0.91,
      },
    ],
    providerAvailable: true,
    modelVersion,
    promptVersion: 'onnx-vision.v1',
  };
}

function abstainResult(retakeReason: string) {
  return {
    candidates: [],
    providerAvailable: true,
    needsRetake: true,
    retakeReason,
    modelVersion: 'onnx-effnet-v1',
    promptVersion: 'onnx-vision.v1',
  };
}

function makeRouterGateway(options: {
  adapters: Record<string, ProviderAdapter>;
  profiles: ProviderProfile[];
  route: RouteConfig;
}) {
  const registry = {
    get: vi.fn((id: string) => {
      const profile = options.profiles.find((item) => item.id === id);
      const adapter = options.adapters[id];
      return profile && adapter ? { profile, adapter } : undefined;
    }),
  } as unknown as ProviderRegistry;
  const callLogs = {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AiCallLogService;
  const routingConfig = {
    routing: {
      providers: options.profiles,
      routes: { 'diagnosis.vision': options.route },
    },
  } as unknown as AiRoutingConfigService;
  const router = new ModelRouterService(registry, callLogs, routingConfig);
  return { gateway: new AiGatewayService(router), callLogs };
}

describe('ONNX vision routing (issue #93)', () => {
  it('ProviderRegistry creates kind onnx and route diagnosis.vision uses it before cloud fallback', async () => {
    const fixture = createOnnxFixture({
      scores: [0.93, 0.07],
      labels: [{ profileId: 'profile-1' }, { profileId: 'profile-out' }],
      inputSize: 32,
    });
    fixtures.push(fixture);
    const config = new ConfigService({
      ONNX_MODEL_PATH: fixture.modelPath,
      ONNX_LABELS_PATH: fixture.labelsPath,
      AI_VISION_BASE_URL: 'https://vision.example.test/v1',
      AI_VISION_API_KEY: 'test-key',
      AI_ROUTING_JSON: JSON.stringify({
        providers: [
          {
            ...onnxProfile,
            modelChecksumSha256: fixture.modelChecksumSha256,
            inputSize: 32,
            limits: { timeoutMs: 5_000 },
          },
          {
            ...cloudProfile,
            baseUrlEnv: 'AI_VISION_BASE_URL',
            apiKeyEnv: 'AI_VISION_API_KEY',
            limits: { timeoutMs: 5_000 },
          },
        ],
        routes: {
          'diagnosis.vision': {
            primary: 'onnx-vision',
            fallback: ['cloud-vision'],
          },
        },
      }),
    });
    const routingConfig = new AiRoutingConfigService(config);
    const registry = new ProviderRegistry(config, routingConfig);
    try {
      await registry.onModuleInit();
      const registered = registry.get('onnx-vision');
      expect(registered?.profile.kind).toBe('onnx');
      expect(typeof registered?.adapter.analyze).toBe('function');

      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const callLogs = {
        record: vi.fn().mockResolvedValue(undefined),
      } as unknown as AiCallLogService;
      const router = new ModelRouterService(registry, callLogs, routingConfig);
      const gateway = new AiGatewayService(router);

      const result = await gateway.analyze(visionInput());

      expect(result).toMatchObject({
        provider: 'onnx',
        providerId: 'onnx-vision',
        modelVersion: 'onnx-effnet-v1',
        promptVersion: 'onnx-vision.v1',
        providerAvailable: true,
        needsRetake: false,
      });
      expect(result.candidates).toHaveLength(1);
      expect(result.candidates[0]).toMatchObject({
        profileId: 'profile-1',
        label: 'Sâu tơ',
      });
      expect(result.candidates[0]?.confidence).toBeCloseTo(0.93, 3);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(callLogs.record).toHaveBeenCalledWith(
        expect.objectContaining({
          useCase: 'diagnosis.vision',
          provider: 'onnx-vision',
          model: 'onnx-effnet-v1',
          status: 'SUCCESS',
        }),
      );
    } finally {
      await registry.onModuleDestroy();
    }
  });

  it('fails fast at registry.onModuleInit when ONNX model cannot be loaded', async () => {
    const fixture = createOnnxFixture({
      scores: [0.93, 0.07],
      labels: [{ profileId: 'profile-1' }, { profileId: 'profile-out' }],
      inputSize: 32,
    });
    fixtures.push(fixture);
    const corruptModel = 'corrupt-onnx';
    writeFileSync(fixture.modelPath, corruptModel);
    const corruptChecksum = createHash('sha256')
      .update(corruptModel)
      .digest('hex');
    const config = new ConfigService({
      ONNX_MODEL_PATH: fixture.modelPath,
      ONNX_LABELS_PATH: fixture.labelsPath,
      AI_ROUTING_JSON: JSON.stringify({
        providers: [
          {
            ...onnxProfile,
            modelChecksumSha256: corruptChecksum,
            inputSize: 32,
          },
        ],
        routes: {
          'diagnosis.vision': { primary: 'onnx-vision' },
        },
      }),
    });
    const routingConfig = new AiRoutingConfigService(config);
    const registry = new ProviderRegistry(config, routingConfig);
    try {
      await expect(registry.onModuleInit()).rejects.toMatchObject({
        code: 'AI_PROVIDER_UNAVAILABLE',
      });
    } finally {
      await registry.onModuleDestroy();
    }
  });

  it('fails fast at registry construction when ONNX env is missing', () => {
    const config = new ConfigService({
      AI_ROUTING_JSON: JSON.stringify({
        providers: [
          {
            ...onnxProfile,
            inputSize: 32,
          },
        ],
        routes: {
          'diagnosis.vision': { primary: 'onnx-vision' },
        },
      }),
    });
    const routingConfig = new AiRoutingConfigService(config);
    expect(() => new ProviderRegistry(config, routingConfig)).toThrow(
      /ONNX_MODEL_PATH/,
    );
  });

  it('fails fast at registry construction when the model checksum mismatches', () => {
    const fixture = createOnnxFixture({
      scores: [0.93, 0.07],
      labels: [{ profileId: 'profile-1' }, { profileId: 'profile-out' }],
      inputSize: 32,
    });
    fixtures.push(fixture);
    const config = new ConfigService({
      ONNX_MODEL_PATH: fixture.modelPath,
      ONNX_LABELS_PATH: fixture.labelsPath,
      AI_ROUTING_JSON: JSON.stringify({
        providers: [
          {
            ...onnxProfile,
            modelChecksumSha256: '0'.repeat(64),
            inputSize: 32,
          },
        ],
        routes: {
          'diagnosis.vision': { primary: 'onnx-vision' },
        },
      }),
    });
    const routingConfig = new AiRoutingConfigService(config);
    expect(() => new ProviderRegistry(config, routingConfig)).toThrow(
      /checksum model không khớp/,
    );
  });

  it('falls back to cloud when ONNX adapter errors', async () => {
    const onnxAnalyze = vi
      .fn()
      .mockRejectedValue(
        serviceUnavailable('AI_PROVIDER_FAILED', 'onnx inference failed'),
      );
    const cloudAnalyze = vi.fn().mockResolvedValue(visionResult('gpt-4o-mini'));
    const { gateway, callLogs } = makeRouterGateway({
      adapters: {
        'onnx-vision': { analyze: onnxAnalyze },
        'cloud-vision': { analyze: cloudAnalyze },
      },
      profiles: [onnxProfile, cloudProfile],
      route: { primary: 'onnx-vision', fallback: ['cloud-vision'] },
    });

    const result = await gateway.analyze(visionInput());

    expect(result.modelVersion).toBe('gpt-4o-mini');
    expect(onnxAnalyze).toHaveBeenCalledTimes(1);
    expect(cloudAnalyze).toHaveBeenCalledTimes(1);
    const record = vi.mocked(callLogs.record);
    expect(record.mock.calls[0]?.[0]).toMatchObject({
      provider: 'onnx-vision',
      status: 'FAILED',
      errorCode: 'AI_PROVIDER_FAILED',
    });
    expect(record.mock.calls[1]?.[0]).toMatchObject({
      provider: 'cloud-vision',
      status: 'SUCCESS',
    });
  });

  it('falls back to cloud when ONNX inference times out', async () => {
    const pending = Promise.withResolvers<void>();
    const onnxAnalyze = vi.fn(() => pending.promise);
    const cloudAnalyze = vi.fn().mockResolvedValue(visionResult('gpt-4o-mini'));
    const { gateway, callLogs } = makeRouterGateway({
      adapters: {
        'onnx-vision': { analyze: onnxAnalyze },
        'cloud-vision': { analyze: cloudAnalyze },
      },
      profiles: [onnxProfile, cloudProfile],
      route: {
        primary: 'onnx-vision',
        fallback: ['cloud-vision'],
        timeoutMs: 20,
      },
    });

    const result = await gateway.analyze(visionInput());

    expect(result.modelVersion).toBe('gpt-4o-mini');
    expect(onnxAnalyze).toHaveBeenCalledTimes(1);
    expect(cloudAnalyze).toHaveBeenCalledTimes(1);
    expect(vi.mocked(callLogs.record).mock.calls[0]?.[0]).toMatchObject({
      provider: 'onnx-vision',
      status: 'FAILED',
      errorCode: 'AI_TIMEOUT',
    });
  });

  it('opens the circuit breaker after 3 ONNX failures and skips ONNX on later calls', async () => {
    const onnxAnalyze = vi
      .fn()
      .mockRejectedValue(serviceUnavailable('AI_PROVIDER_FAILED', 'onnx down'));
    const cloudAnalyze = vi.fn().mockResolvedValue(visionResult('gpt-4o-mini'));
    const { gateway } = makeRouterGateway({
      adapters: {
        'onnx-vision': { analyze: onnxAnalyze },
        'cloud-vision': { analyze: cloudAnalyze },
      },
      profiles: [onnxProfile, cloudProfile],
      route: {
        primary: 'onnx-vision',
        fallback: ['cloud-vision'],
        timeoutMs: 50,
      },
    });

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const result = await gateway.analyze(visionInput());
      expect(result.modelVersion).toBe('gpt-4o-mini');
    }

    expect(onnxAnalyze).toHaveBeenCalledTimes(3);
    expect(cloudAnalyze).toHaveBeenCalledTimes(4);
  });

  it.each(['LOW_CONFIDENCE', 'NO_CATALOG_MATCH', 'SPECIES_UNKNOWN'])(
    'falls back to cloud when ONNX abstains with %s',
    async (retakeReason) => {
      const onnxAnalyze = vi
        .fn()
        .mockResolvedValue(abstainResult(retakeReason));
      const cloudAnalyze = vi
        .fn()
        .mockResolvedValue(visionResult('gpt-4o-mini'));
      const { gateway, callLogs } = makeRouterGateway({
        adapters: {
          'onnx-vision': { analyze: onnxAnalyze },
          'cloud-vision': { analyze: cloudAnalyze },
        },
        profiles: [onnxProfile, cloudProfile],
        route: {
          primary: 'onnx-vision',
          fallback: ['cloud-vision'],
        },
      });

      const input = visionInput();
      const result = await gateway.analyze(input);

      expect(result.modelVersion).toBe('gpt-4o-mini');
      expect(result.needsRetake).toBeUndefined();
      expect(onnxAnalyze).toHaveBeenCalledTimes(1);
      expect(cloudAnalyze).toHaveBeenCalledTimes(1);
      expect(cloudAnalyze).toHaveBeenCalledWith(input, undefined);
      const record = vi.mocked(callLogs.record);
      expect(record.mock.calls[0]?.[0]).toMatchObject({
        provider: 'onnx-vision',
        status: 'SUCCESS',
      });
      expect(record.mock.calls[1]?.[0]).toMatchObject({
        provider: 'cloud-vision',
        status: 'SUCCESS',
      });
    },
  );

  it.each(['IMAGE_INVALID', 'NO_IMAGES', 'NO_APPROVED_CATALOG'])(
    'does not fall back to cloud when ONNX abstains with %s',
    async (retakeReason) => {
      const onnxAnalyze = vi
        .fn()
        .mockResolvedValue(abstainResult(retakeReason));
      const cloudAnalyze = vi
        .fn()
        .mockResolvedValue(visionResult('gpt-4o-mini'));
      const { gateway } = makeRouterGateway({
        adapters: {
          'onnx-vision': { analyze: onnxAnalyze },
          'cloud-vision': { analyze: cloudAnalyze },
        },
        profiles: [onnxProfile, cloudProfile],
        route: {
          primary: 'onnx-vision',
          fallback: ['cloud-vision'],
        },
      });

      const result = await gateway.analyze(visionInput());

      expect(result).toMatchObject({
        needsRetake: true,
        retakeReason,
        modelVersion: 'onnx-effnet-v1',
      });
      expect(cloudAnalyze).not.toHaveBeenCalled();
    },
  );

  it('returns the ONNX abstention when cloud fallback fails', async () => {
    const onnxAnalyze = vi
      .fn()
      .mockResolvedValue(abstainResult('LOW_CONFIDENCE'));
    const cloudAnalyze = vi
      .fn()
      .mockRejectedValue(
        serviceUnavailable('AI_PROVIDER_FAILED', 'cloud down'),
      );
    const { gateway, callLogs } = makeRouterGateway({
      adapters: {
        'onnx-vision': { analyze: onnxAnalyze },
        'cloud-vision': { analyze: cloudAnalyze },
      },
      profiles: [onnxProfile, cloudProfile],
      route: {
        primary: 'onnx-vision',
        fallback: ['cloud-vision'],
      },
    });

    const result = await gateway.analyze(visionInput());

    expect(result).toMatchObject({
      needsRetake: true,
      retakeReason: 'LOW_CONFIDENCE',
      modelVersion: 'onnx-effnet-v1',
    });
    const record = vi.mocked(callLogs.record);
    expect(record.mock.calls[0]?.[0]).toMatchObject({
      provider: 'onnx-vision',
      status: 'SUCCESS',
    });
    expect(record.mock.calls[1]?.[0]).toMatchObject({
      provider: 'cloud-vision',
      status: 'FAILED',
      errorCode: 'AI_PROVIDER_FAILED',
    });
  });
  it('never falls back to local provider for diagnosis.vision', async () => {
    const onnxAnalyze = vi
      .fn()
      .mockRejectedValue(serviceUnavailable('AI_PROVIDER_FAILED', 'onnx down'));
    const localAnalyze = vi.fn().mockResolvedValue(visionResult('fake'));
    const { gateway } = makeRouterGateway({
      adapters: {
        'onnx-vision': { analyze: onnxAnalyze },
        'local-dev': { analyze: localAnalyze },
      },
      profiles: [onnxProfile, localProfile],
      route: {
        primary: 'onnx-vision',
        fallback: ['local-dev'],
      },
    });

    await expect(gateway.analyze(visionInput())).rejects.toMatchObject({
      code: 'AI_PROVIDER_UNAVAILABLE',
      httpStatus: 503,
    });
    expect(localAnalyze).not.toHaveBeenCalled();
  });
});
