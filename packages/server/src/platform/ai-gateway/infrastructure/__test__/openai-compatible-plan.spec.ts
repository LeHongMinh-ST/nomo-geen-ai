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
  capabilities: ['tool.plan'],
  limits: { timeoutMs: 5000 },
};

const tools = [
  {
    name: 'read_garden',
    description: 'Đọc hồ sơ vườn',
    parameters: {
      type: 'object',
      properties: { heard: { type: 'string' } },
      required: ['heard'],
      additionalProperties: false,
    },
  },
];

function makeProvider() {
  return new OpenAiCompatibleProvider(
    new ConfigService({
      AI_BASE_URL: 'https://api.deepseek.com',
      AI_API_KEY: 'test-key',
      AI_TIMEOUT_MS: 5000,
    }),
    profile,
  );
}

function response(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OpenAiCompatibleProvider.plan', () => {
  it('gửi tool_choice required, trả nhiều lời gọi và đọc cache usage', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response({
        model: 'deepseek-flash',
        choices: [
          {
            message: {
              tool_calls: [
                {
                  function: {
                    name: 'read_garden',
                    arguments: '{"heard":"xem diện tích vườn"}',
                  },
                },
                {
                  function: {
                    name: 'read_garden',
                    arguments: '{"heard":"xem tên vườn"}',
                  },
                },
              ],
            },
          },
        ],
        usage: {
          prompt_tokens: 100,
          completion_tokens: 20,
          prompt_cache_hit_tokens: 80,
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await makeProvider().plan({
      vocabulary: 'Cải ngọt, tưới',
      user: '<<<TRANSCRIPT>>>\nXem vườn\n<<<END_TRANSCRIPT>>>',
      tools,
    });

    expect(result.calls).toEqual([
      { name: 'read_garden', arguments: { heard: 'xem diện tích vườn' } },
      { name: 'read_garden', arguments: { heard: 'xem tên vườn' } },
    ]);
    expect(result.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      cachedInputTokens: 80,
    });
    const request = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as Record<string, unknown>;
    expect(request.tool_choice).toBe('required');
    expect(request.response_format).toBeUndefined();
    expect(request.user_id).toBeUndefined();
    expect((request.tools as unknown[])[0]).toMatchObject({
      type: 'function',
      function: { name: 'read_garden' },
    });
    expect(
      String((request.messages as Array<{ content: string }>)[0]?.content),
    ).toContain('TỪ VỰNG');
  });

  it('phần đầu lời gọi giống nhau cho hai hộ khác nhau', async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      response({
        model: 'deepseek-flash',
        choices: [
          {
            message: {
              tool_calls: [
                {
                  function: { name: 'read_garden', arguments: '{"heard":"a"}' },
                },
              ],
            },
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = makeProvider();
    await provider.plan({
      vocabulary: 'Cải ngọt',
      user: 'Hộ A: luống cải',
      tools,
    });
    await provider.plan({
      vocabulary: 'Cải ngọt',
      user: 'Hộ B: luống rau muống',
      tools,
    });
    const first = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
      tools: unknown[];
    };
    const second = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
      tools: unknown[];
    };
    expect(first.messages[0]?.content).toBe(second.messages[0]?.content);
    expect(first.tools).toEqual(second.tools);
  });

  it('ném AI_INVALID_OUTPUT khi tham số không phải JSON hoặc không có lời gọi', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          response({
            choices: [
              {
                message: {
                  tool_calls: [
                    { function: { name: 'read_garden', arguments: '{bad' } },
                  ],
                },
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          response({ choices: [{ message: { content: '{}' } }] }),
        ),
    );
    const provider = makeProvider();
    await expect(
      provider.plan({ vocabulary: 'v', user: 'u', tools }),
    ).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT' });
    await expect(
      provider.plan({ vocabulary: 'v', user: 'u', tools }),
    ).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT' });
  });

  it('ánh xạ 429 và quá giờ thành lỗi có mã', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 429 }))
        .mockRejectedValueOnce(
          Object.assign(new Error('timeout'), { name: 'TimeoutError' }),
        ),
    );
    const provider = makeProvider();
    await expect(
      provider.plan({ vocabulary: 'v', user: 'u', tools }),
    ).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    await expect(
      provider.plan({ vocabulary: 'v', user: 'u', tools }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
  });
});
