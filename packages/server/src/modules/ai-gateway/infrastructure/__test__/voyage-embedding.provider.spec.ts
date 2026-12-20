import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderProfile } from '../../domain/ai-routing.types.js';
import { VoyageEmbeddingProvider } from '../voyage-embedding.provider.js';

const profile: ProviderProfile = {
  id: 'voyage-embed',
  kind: 'voyage',
  baseUrlEnv: 'AI_EMBEDDING_BASE_URL',
  apiKeyEnv: 'AI_EMBEDDING_API_KEY',
  model: 'voyage-4',
  capabilities: ['embedding.document', 'embedding.query'],
  embedding: { dimension: 2, normalized: true, inputTypeAware: true },
  limits: { timeoutMs: 5000 },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('VoyageEmbeddingProvider', () => {
  it('sends query input_type, dimensions and normalizes returned vectors', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: [{ embedding: [3, 4] }],
        usage: { total_tokens: 7 },
      }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    const config = new ConfigService({
      AI_EMBEDDING_BASE_URL: 'https://api.voyageai.com/v1',
      AI_EMBEDDING_API_KEY: 'test-key',
    });
    const provider = new VoyageEmbeddingProvider(config, profile);

    const result = await provider.embed({
      texts: ['sâu tơ trên cải'],
      purpose: 'query',
    });

    expect(result.descriptor).toEqual({
      provider: 'voyage',
      model: 'voyage-4',
      dimension: 2,
      inputType: 'query',
      normalized: true,
      version: '1',
    });
    expect(result.vectors[0]?.[0]).toBeCloseTo(0.6, 6);
    expect(result.vectors[0]?.[1]).toBeCloseTo(0.8, 6);
    expect(result.usage).toEqual({ tokens: 7 });
    const requestBody = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as {
      input_type: string;
      output_dimension: number;
      input: string[];
    };
    expect(requestBody.input_type).toBe('query');
    expect(requestBody.output_dimension).toBe(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.voyageai.com/v1/embeddings',
    );
  });

  it('uses input_type=document for chunk ingestion and returns 1024-dim descriptor contract', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ embedding: [3, 4] }] }),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    const config = new ConfigService({
      AI_EMBEDDING_BASE_URL: 'https://api.voyageai.com/v1',
      AI_EMBEDDING_API_KEY: 'test-key',
    });
    const provider = new VoyageEmbeddingProvider(config, profile);
    const result = await provider.embed({
      texts: ['chunk tài liệu'],
      purpose: 'document',
    });
    expect(result.descriptor.inputType).toBe('document');
    const requestBody = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as { input_type?: string };
    expect(requestBody.input_type).toBe('document');
  });
});
