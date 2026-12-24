import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../../shared/errors/domain-error.js';
import type { ProviderAdapter } from '../../domain/ai-provider.adapter.js';
import type { AiRoutingConfig } from '../../domain/ai-routing.types.js';
import type { AiRoutingConfigService } from '../../infrastructure/config/ai-routing.config.js';
import type { AiCallLogService } from '../ai-call-log.service.js';
import {
  AI_CALLS_PER_DAY,
  ASR_CALLS_PER_DAY,
  ModelRouterService,
} from '../model-router.service.js';
import type { ProviderRegistry } from '../provider-registry.service.js';

function setup(options: {
  enabled?: boolean;
  total?: number;
  asr?: number;
  countError?: boolean;
}) {
  const answer = { conclusion: 'ok', steps: [], citedKnowledgeIds: [] };
  const adapter: ProviderAdapter = {
    generateAnswer: vi.fn().mockResolvedValue(answer),
  };
  const registry = {
    get: vi.fn(() => ({
      profile: {
        id: 'primary',
        model: 'm',
        capabilities: ['llm.answer', 'embedding.query'],
      },
      adapter,
    })),
  } as unknown as ProviderRegistry;
  const countRecent = vi.fn(async () => {
    if (options.countError) throw new Error('db down');
    return { total: options.total ?? 0, asr: options.asr ?? 0 };
  });
  const callLogs = {
    countRecent,
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AiCallLogService;
  const routingConfig = {
    routing: {
      providers: [],
      routes: {
        'assistant.answer': { primary: 'primary' },
        'speech.asr': { primary: 'primary' },
        'rag.embed.queries': { primary: 'primary' },
      },
    } satisfies AiRoutingConfig['routes'],
  } as unknown as AiRoutingConfigService;
  const config = {
    get: (key: string) =>
      key === 'QUOTA_ENFORCED' ? (options.enabled ?? true) : undefined,
  } as unknown as ConfigService;
  return {
    router: new ModelRouterService(registry, callLogs, routingConfig, config),
    countRecent,
    adapter,
  };
}

function execute(
  router: ModelRouterService,
  useCase: 'assistant.answer' | 'speech.asr' | 'rag.embed.queries',
) {
  return router.execute({
    useCase,
    context: { householdId: 'household-1' },
    invoke: (adapter) => {
      if (useCase === 'assistant.answer' && adapter.generateAnswer) {
        return adapter.generateAnswer({ question: 'Q', knowledge: [] });
      }
      return Promise.resolve({ ok: true });
    },
  });
}

describe('ModelRouterService daily AI cap', () => {
  it('allows call 199 and blocks call 200 and beyond', async () => {
    const before = setup({ total: AI_CALLS_PER_DAY - 1 });
    await expect(
      execute(before.router, 'assistant.answer'),
    ).resolves.toBeTruthy();
    const blocked = setup({ total: AI_CALLS_PER_DAY });
    await expect(execute(blocked.router, 'assistant.answer')).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof DomainError &&
        error.code === 'AI_DAILY_LIMIT' &&
        error.httpStatus === 429,
    );
    expect(blocked.adapter.generateAnswer).not.toHaveBeenCalled();
  });

  it('blocks ASR after 60 ASR calls without blocking other use cases', async () => {
    const blockedAsr = setup({ total: 60, asr: ASR_CALLS_PER_DAY });
    await expect(
      execute(blockedAsr.router, 'speech.asr'),
    ).rejects.toMatchObject({
      code: 'AI_DAILY_LIMIT',
      httpStatus: 429,
    });
    const other = setup({ total: 60, asr: ASR_CALLS_PER_DAY });
    await expect(
      execute(other.router, 'assistant.answer'),
    ).resolves.toBeTruthy();
  });

  it('counts in-flight calls so a burst with one slot left lets exactly one through', async () => {
    const { router, countRecent, adapter } = setup({
      total: AI_CALLS_PER_DAY - 1,
    });
    const hold = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    vi.mocked(adapter.generateAnswer).mockImplementation(async () => {
      started.resolve();
      await hold.promise;
      return { conclusion: 'ok', steps: [], citedKnowledgeIds: [] };
    });
    const calls = Array.from({ length: 10 }, () =>
      execute(router, 'assistant.answer'),
    );
    await started.promise;
    await Promise.resolve();
    hold.resolve();
    const results = await Promise.allSettled(calls);
    const fulfilled = results.filter((item) => item.status === 'fulfilled');
    const rejected = results.filter((item) => item.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    expect(
      rejected.every(
        (item) =>
          item.status === 'rejected' &&
          item.reason instanceof DomainError &&
          item.reason.code === 'AI_DAILY_LIMIT',
      ),
    ).toBe(true);
    expect(countRecent).toHaveBeenCalled();
  });

  it('never counts or blocks rag.* use cases', async () => {
    const { router, countRecent } = setup({ total: 500 });
    await expect(execute(router, 'rag.embed.queries')).resolves.toBeTruthy();
    expect(countRecent).not.toHaveBeenCalled();
  });

  it('skips counting when the switch is off or there is no household', async () => {
    const disabled = setup({ enabled: false, total: 500 });
    await expect(
      execute(disabled.router, 'assistant.answer'),
    ).resolves.toBeTruthy();
    expect(disabled.countRecent).not.toHaveBeenCalled();

    const enabled = setup({ total: 0 });
    await expect(
      enabled.router.execute({
        useCase: 'assistant.answer',
        invoke: (adapter) =>
          adapter.generateAnswer?.({ question: 'Q', knowledge: [] }) ??
          Promise.resolve({}),
      }),
    ).resolves.toBeTruthy();
    expect(enabled.countRecent).not.toHaveBeenCalled();
  });

  it('lets the call through when counting fails', async () => {
    const { router } = setup({ countError: true });
    await expect(execute(router, 'assistant.answer')).resolves.toBeTruthy();
  });
});
