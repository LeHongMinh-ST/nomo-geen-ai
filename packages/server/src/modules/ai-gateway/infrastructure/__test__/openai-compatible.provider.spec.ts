import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderProfile } from '../../domain/ai-routing.types.js';
import { OpenAiCompatibleProvider } from '../openai-compatible.provider.js';

const profile: ProviderProfile = {
  id: 'deepseek-main',
  kind: 'openai-compatible',
  baseUrlEnv: 'AI_BASE_URL',
  apiKeyEnv: 'AI_API_KEY',
  model: 'deepseek-flash',
  visionModel: 'deepseek-flash',
  capabilities: ['llm.answer', 'vision.analyze'],
  limits: { timeoutMs: 5000 },
};

function fakeResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as unknown as Response;
}

function makeProvider() {
  const config = new ConfigService({
    AI_BASE_URL: 'https://api.deepseek.com',
    AI_API_KEY: 'test-key',
    AI_MODEL: 'deepseek-flash',
    AI_TIMEOUT_MS: 5000,
  });
  return new OpenAiCompatibleProvider(config, profile);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OpenAiCompatibleProvider', () => {
  it('repairs invalid structured output once and returns usage metadata', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        fakeResponse({
          model: 'deepseek-flash',
          choices: [{ message: { content: '{"conclusion":123}' } }],
          usage: { prompt_tokens: 12, completion_tokens: 4 },
        }),
      )
      .mockResolvedValueOnce(
        fakeResponse({
          model: 'deepseek-flash',
          choices: [
            {
              message: {
                content: JSON.stringify({
                  conclusion: 'Theo tri thức đã duyệt',
                  steps: ['Bước 1'],
                  citedKnowledgeIds: ['kb-1'],
                  citedChunkIds: ['chunk-1'],
                }),
              },
            },
          ],
          usage: { prompt_tokens: 20, completion_tokens: 8 },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const provider = makeProvider();
    const result = await provider.generateAnswer({
      question: 'Sâu tơ xử lý sao?',
      knowledge: [
        {
          id: 'kb-1',
          chunkId: 'chunk-1',
          version: 1,
          title: 'Phòng trừ sâu tơ',
          summary: 'Bắt sâu thủ công',
          excerpt: 'Kiểm tra mặt dưới lá.',
          kind: 'PEST_DISEASE',
        },
      ],
    });

    expect(result.conclusion).toBe('Theo tri thức đã duyệt');
    expect(result.citedChunkIds).toEqual(['chunk-1']);
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 8 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondCall = fetchMock.mock.calls[1];
    const requestBody = JSON.parse(String(secondCall?.[1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(requestBody.messages.at(-1)?.content).toContain('JSON/schema');
  });

  it('passes approved label catalog to vision prompt and parses retake result', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      fakeResponse({
        model: 'deepseek-flash',
        choices: [
          {
            message: {
              content: JSON.stringify({
                candidates: [],
                needsRetake: true,
                retakeReason: 'Ảnh quá mờ',
              }),
            },
          },
        ],
        usage: { prompt_tokens: 50, completion_tokens: 5 },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const provider = makeProvider();
    const result = await provider.analyze({
      images: [
        {
          mediaId: 'media-1',
          mime: 'image/jpeg',
          data: Buffer.from([1, 2, 3]),
        },
      ],
      catalog: [{ profileId: 'profile-1', label: 'Sâu tơ' }],
    });

    expect(result.providerAvailable).toBe(true);
    expect(result.needsRetake).toBe(true);
    expect(result.retakeReason).toBe('Ảnh quá mờ');
    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      messages: Array<{ content: unknown }>;
    };
    expect(JSON.stringify(request.messages)).toContain('profile-1');
    expect(JSON.stringify(request.messages)).toContain('Sâu tơ');
  });
});
