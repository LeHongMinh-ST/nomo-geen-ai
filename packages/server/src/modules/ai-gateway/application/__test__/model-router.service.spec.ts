import { describe, expect, it, vi } from 'vitest';
import { serviceUnavailable } from '../../../../shared/errors/domain-error.js';
import type { ProviderAdapter } from '../../domain/ai-provider.adapter.js';
import type {
  AiRoutingConfig,
  ProviderProfile,
} from '../../domain/ai-routing.types.js';
import type { AiRoutingConfigService } from '../../infrastructure/config/ai-routing.config.js';
import type { AiCallLogService } from '../ai-call-log.service.js';
import { ModelRouterService } from '../model-router.service.js';
import type { ProviderRegistry } from '../provider-registry.service.js';

const primaryProfile: ProviderProfile = {
  id: 'primary',
  kind: 'openai-compatible',
  model: 'model-primary',
  capabilities: ['llm.answer'],
};

const fallbackProfile: ProviderProfile = {
  id: 'fallback',
  kind: 'openai-compatible',
  model: 'model-fallback',
  capabilities: ['llm.answer'],
};

function makeRouter(options: {
  routes: AiRoutingConfig['routes'];
  primary?: ProviderAdapter;
  fallback?: ProviderAdapter;
}) {
  const adapters = new Map<string, ProviderAdapter>([
    ['primary', options.primary ?? {}],
    ['fallback', options.fallback ?? {}],
  ]);
  const profiles = new Map<string, ProviderProfile>([
    ['primary', primaryProfile],
    ['fallback', fallbackProfile],
  ]);
  const registry = {
    get: vi.fn((id: string) => {
      const profile = profiles.get(id);
      const adapter = adapters.get(id);
      return profile && adapter ? { profile, adapter } : undefined;
    }),
  } as unknown as ProviderRegistry;
  const routingConfig = {
    routing: {
      providers: [primaryProfile, fallbackProfile],
      routes: options.routes,
    },
  } as unknown as AiRoutingConfigService;
  const callLogs = {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AiCallLogService;
  return {
    router: new ModelRouterService(registry, callLogs, routingConfig),
    callLogs,
  };
}

describe('ModelRouterService', () => {
  it('falls back when primary fails and logs both attempts', async () => {
    const answer = {
      conclusion: 'Theo tri thức đã duyệt',
      steps: ['Bước 1'],
      citedKnowledgeIds: ['kb-1'],
      modelVersion: 'fallback-real',
      promptVersion: 'test.v1',
      usage: { inputTokens: 10, outputTokens: 5 },
    };
    const primary: ProviderAdapter = {
      generateAnswer: vi
        .fn()
        .mockRejectedValue(serviceUnavailable('AI_PROVIDER_FAILED', 'down')),
    };
    const fallback: ProviderAdapter = {
      generateAnswer: vi.fn().mockResolvedValue(answer),
    };
    const { router, callLogs } = makeRouter({
      routes: {
        'assistant.answer': { primary: 'primary', fallback: ['fallback'] },
      },
      primary,
      fallback,
    });

    const result = await router.execute({
      useCase: 'assistant.answer',
      context: {
        householdId: 'household-1',
        policyVersion: 'assistant.mvp1.1',
        kbVersion: 'kb-eval@1',
      },
      invoke: (adapter) => {
        if (!adapter.generateAnswer) throw new Error('missing method');
        return adapter.generateAnswer({
          question: 'Sâu tơ?',
          knowledge: [],
        });
      },
      metaOf: (value) => ({
        modelVersion: value.modelVersion,
        promptVersion: value.promptVersion,
        usage: value.usage,
      }),
    });

    expect(result).toBe(answer);
    const record = vi.mocked(callLogs.record);
    expect(record).toHaveBeenCalledTimes(2);
    expect(record.mock.calls[0]?.[0]).toMatchObject({
      provider: 'primary',
      status: 'FAILED',
      errorCode: 'AI_PROVIDER_FAILED',
      householdId: 'household-1',
    });
    expect(record.mock.calls[1]?.[0]).toMatchObject({
      provider: 'fallback',
      status: 'SUCCESS',
      model: 'fallback-real',
      inputTokens: 10,
      outputTokens: 5,
      policyVersion: 'assistant.mvp1.1',
      kbVersion: 'kb-eval@1',
    });
    expect(record.mock.calls[0]?.[0]?.requestId).toBe(
      record.mock.calls[1]?.[0]?.requestId,
    );
  });

  it('rejects when route is not configured', async () => {
    const { router } = makeRouter({ routes: {} });
    await expect(
      router.execute({
        useCase: 'assistant.answer',
        invoke: async () => 'never',
      }),
    ).rejects.toMatchObject({ code: 'AI_CAPABILITY_UNSUPPORTED' });
  });

  it('skips providers outside required data region', async () => {
    const internalProfile: ProviderProfile = {
      ...fallbackProfile,
      id: 'internal',
      dataRegion: 'internal',
    };
    const adapter: ProviderAdapter = {
      generateAnswer: vi.fn().mockResolvedValue({
        conclusion: 'OK',
        steps: [],
        citedKnowledgeIds: [],
        modelVersion: 'internal-v1',
        promptVersion: 'test.v1',
      }),
    };
    const registry = {
      get: vi.fn((id: string) =>
        id === 'primary'
          ? { profile: primaryProfile, adapter: {} }
          : id === 'internal'
            ? { profile: internalProfile, adapter }
            : undefined,
      ),
    } as unknown as ProviderRegistry;
    const callLogs = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AiCallLogService;
    const routingConfig = {
      routing: {
        providers: [primaryProfile, internalProfile],
        routes: {
          'assistant.answer': {
            primary: 'primary',
            fallback: ['internal'],
            requireDataRegion: 'internal',
          },
        },
      },
    } as unknown as AiRoutingConfigService;
    const router = new ModelRouterService(registry, callLogs, routingConfig);

    const result = await router.execute({
      useCase: 'assistant.answer',
      invoke: (current) => {
        if (!current.generateAnswer) throw new Error('missing method');
        return current.generateAnswer({ question: 'Q', knowledge: [] });
      },
    });

    expect(result.modelVersion).toBe('internal-v1');
    expect(callLogs.record).toHaveBeenCalledTimes(1);
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'internal', status: 'SUCCESS' }),
    );
  });
});
