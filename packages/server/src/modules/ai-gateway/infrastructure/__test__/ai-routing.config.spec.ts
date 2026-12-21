import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import {
  AiRoutingConfigService,
  hasEmbeddingRoutes,
} from '../config/ai-routing.config.js';

describe('AI routing embedding config (#71)', () => {
  it('builds embedding provider and both rag routes from env shorthand', () => {
    const service = new AiRoutingConfigService(
      new ConfigService({
        AI_PROVIDER: 'local',
        AI_EMBEDDING_PROVIDER: 'voyage',
        AI_EMBEDDING_MODEL: 'voyage-3',
        AI_EMBEDDING_BASE_URL: 'https://api.voyageai.com/v1',
        AI_EMBEDDING_API_KEY: 'test',
        AI_EMBEDDING_DIMENSION: '1024',
      }),
    );
    expect(hasEmbeddingRoutes(service.routing)).toBe(true);
    expect(service.routing.routes['rag.embed.documents']?.primary).toBe(
      'embedding',
    );
    expect(service.routing.routes['rag.embed.queries']?.primary).toBe(
      'embedding',
    );
    expect(
      service.routing.providers.find((provider) => provider.id === 'embedding'),
    ).toMatchObject({
      kind: 'voyage',
      model: 'voyage-3',
      embedding: { dimension: 1024, normalized: true, inputTypeAware: true },
    });
  });

  it('leaves embedding routes absent and reports not configured in local fallback', () => {
    const service = new AiRoutingConfigService(
      new ConfigService({ AI_PROVIDER: 'local' }),
    );
    expect(hasEmbeddingRoutes(service.routing)).toBe(false);
  });

  it('defaults openai-compatible embedding to inputTypeAware=false', () => {
    const service = new AiRoutingConfigService(
      new ConfigService({
        AI_PROVIDER: 'local',
        AI_EMBEDDING_PROVIDER: 'openai-compatible',
        AI_EMBEDDING_MODEL: 'text-embedding-3-small',
        AI_EMBEDDING_DIMENSION: '1024',
      }),
    );
    expect(
      service.routing.providers.find((provider) => provider.id === 'embedding'),
    ).toMatchObject({
      kind: 'openai-compatible',
      embedding: { dimension: 1024, inputTypeAware: false },
    });
  });

  it('fails clearly for invalid embedding env config', () => {
    expect(
      () =>
        new AiRoutingConfigService(
          new ConfigService({
            AI_PROVIDER: 'local',
            AI_EMBEDDING_PROVIDER: 'unknown-provider',
          }),
        ),
    ).toThrow(/AI_EMBEDDING_PROVIDER/);

    expect(
      () =>
        new AiRoutingConfigService(
          new ConfigService({
            AI_PROVIDER: 'local',
            AI_EMBEDDING_PROVIDER: 'voyage',
            AI_EMBEDDING_DIMENSION: 'not-a-number',
          }),
        ),
    ).toThrow(/AI_EMBEDDING_DIMENSION/);

    expect(
      () =>
        new AiRoutingConfigService(
          new ConfigService({
            AI_PROVIDER: 'local',
            AI_EMBEDDING_PROVIDER: 'voyage',
            AI_EMBEDDING_DIMENSION: '768',
          }),
        ),
    ).toThrow(/1024/);
  });

  it('builds a deepseek legacy profile for all text, vision and speech routes', () => {
    const service = new AiRoutingConfigService(
      new ConfigService({
        AI_PROVIDER: 'deepseek',
        AI_BASE_URL: 'https://api.deepseek.com',
        AI_API_KEY: 'test',
      }),
    );
    expect(service.routing.providers[0]).toMatchObject({
      id: 'primary',
      kind: 'deepseek',
      baseUrlEnv: 'AI_BASE_URL',
      apiKeyEnv: 'AI_API_KEY',
      model: 'deepseek-flash',
      visionModel: 'deepseek-flash',
      asrModel: 'deepseek-asr',
      ttsModel: 'deepseek-tts',
      capabilities: [
        'llm.answer',
        'intent.extract',
        'vision.analyze',
        'asr.transcribe',
        'tts.synthesize',
      ],
    });
    expect(service.routing.routes['diagnosis.vision']?.primary).toBe('primary');
    expect(service.routing.routes['speech.asr']?.primary).toBe('primary');
    expect(service.routing.routes['speech.tts']?.primary).toBe('primary');
  });

  it('logs WARN once when embedding routes are missing (local lexical fallback)', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const previousVitest = process.env.VITEST;
    process.env.VITEST = '';
    try {
      const service = new AiRoutingConfigService(
        new ConfigService({ AI_PROVIDER: 'local' }),
      );
      expect(hasEmbeddingRoutes(service.routing)).toBe(false);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('lexical fallback');
    } finally {
      if (previousVitest === undefined) {
        delete process.env.VITEST;
      } else {
        process.env.VITEST = previousVitest;
      }
      warn.mockRestore();
    }
  });
});
