import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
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
});
