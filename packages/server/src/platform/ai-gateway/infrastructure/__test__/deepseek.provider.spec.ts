import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderProfile } from '../../domain/ai-routing.types.js';
import { DeepSeekProvider } from '../deepseek.provider.js';

const profile: ProviderProfile = {
  id: 'deepseek-main',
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
  limits: { timeoutMs: 5_000 },
};

function makeProvider(baseUrl = 'https://api.deepseek.com') {
  return new DeepSeekProvider(
    new ConfigService({
      AI_BASE_URL: baseUrl,
      AI_API_KEY: 'test-key',
      AI_TIMEOUT_MS: 5_000,
    }),
    profile,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DeepSeekProvider', () => {
  it('trả dần từng câu đã viết xong và vẫn đủ câu trả lời cuối', async () => {
    const json = JSON.stringify({
      citedKnowledgeIds: ['k1'],
      conclusion: 'Tưới sáng sớm. Tránh tưới trưa.',
      steps: ['Tưới gốc.'],
    });
    const events = [
      ...(json.match(/[\s\S]{1,7}/g) ?? []).map((content) => ({
        model: 'deepseek-flash',
        choices: [{ delta: { content } }],
      })),
      { choices: [], usage: { prompt_tokens: 9, completion_tokens: 4 } },
    ].map((event) => `data: ${JSON.stringify(event)}\n\n`);
    const bytes = new TextEncoder().encode(
      `${events.join('')}data: [DONE]\n\n`,
    );
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        new ReadableStream({
          start(controller) {
            // Cắt giữa dòng và giữa chữ có dấu.
            for (let at = 0; at < bytes.length; at += 13) {
              controller.enqueue(bytes.slice(at, at + 13));
            }
            controller.close();
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const drafts: string[] = [];

    const answer = await makeProvider().generateAnswer(
      { question: 'Tưới lúc nào?', knowledge: [] },
      undefined,
      (draft) => drafts.push([draft.conclusion, ...draft.steps].join('|')),
    );

    expect([...new Set(drafts)]).toEqual([
      'Tưới sáng sớm.',
      'Tưới sáng sớm. Tránh tưới trưa.',
      'Tưới sáng sớm. Tránh tưới trưa.|Tưới gốc.',
    ]);
    expect(answer).toMatchObject({
      conclusion: 'Tưới sáng sớm. Tránh tưới trưa.',
      steps: ['Tưới gốc.'],
      modelVersion: 'deepseek-flash',
      usage: { inputTokens: 9, outputTokens: 4 },
    });
    const request = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as Record<string, unknown>;
    expect(request).toMatchObject({
      stream: true,
      thinking: { type: 'enabled' },
    });
    expect(request.temperature).toBeUndefined();
  });

  it('bật suy luận khi hiểu ý và trả lời, không ép cấu hình cho đọc ảnh', async () => {
    const reply = (value: unknown) =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(value) } }],
        }),
        { status: 200 },
      );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ mode: 'ASK', confidence: 1, items: [] }))
      .mockResolvedValueOnce(reply({ conclusion: 'Tưới sáng sớm.' }))
      .mockResolvedValueOnce(reply({ candidates: [], needsRetake: true }));
    vi.stubGlobal('fetch', fetchMock);
    const provider = makeProvider();

    await provider.extract('Tưới lúc nào?');
    await provider.generateAnswer({ question: 'Tưới lúc nào?', knowledge: [] });
    await provider.analyze({
      images: [{ mediaId: 'm', mime: 'image/png', data: Buffer.from('x') }],
    });

    const sent = fetchMock.mock.calls.map(
      ([, init]) => JSON.parse(String((init as RequestInit).body)).thinking,
    );
    expect(sent).toEqual([{ type: 'enabled' }, { type: 'enabled' }, undefined]);
  });

  it('gọi web tool của DeepSeek khi bật webSearch và đọc citation annotations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'deepseek-flash',
          choices: [
            {
              message: {
                content: 'Giá cà chua hôm nay tăng nhẹ.',
                annotations: [
                  {
                    type: 'url_citation',
                    url_citation: {
                      url: 'https://example.com/gia-ca-chua',
                      title: 'Giá cà chua',
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 12, completion_tokens: 9 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = new DeepSeekProvider(
      new ConfigService({
        AI_BASE_URL: 'https://api.deepseek.com',
        AI_API_KEY: 'test-key',
        AI_TIMEOUT_MS: 5_000,
        DEEPSEEK_WEB_SEARCH_ENABLED: 'true',
      }),
      profile,
    );

    const answer = await provider.generateAnswer({
      question: 'Giá cà chua hôm nay thế nào?',
      knowledge: [],
      webSearch: true,
    });

    expect(provider.supportsWebSearch()).toBe(true);
    expect(answer).toMatchObject({
      conclusion: 'Giá cà chua hôm nay tăng nhẹ.',
      webCitations: [
        { url: 'https://example.com/gia-ca-chua', title: 'Giá cà chua' },
      ],
      modelVersion: 'deepseek-flash',
      provider: 'deepseek',
      providerId: 'deepseek-main',
    });
    const request = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as Record<string, unknown>;
    expect(request).toMatchObject({
      model: 'deepseek-flash',
      thinking: { type: 'enabled' },
      tools: [{ type: 'deepseek_web_search' }, { type: 'deepseek_read_url' }],
    });
    expect(request.response_format).toBeUndefined();
  });

  it('tìm web từ ảnh, bỏ EXIF/GPS và không gửi response_format', async () => {
    const rawWithGps = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 3,
        background: { r: 40, g: 120, b: 60 },
      },
    })
      .jpeg()
      .withExif({
        IFD0: { Make: 'SecretPhone', Model: 'GPS-Test' },
        IFD3: {
          GPSLatitude: '21/1 0/1 0/1',
          GPSLatitudeRef: 'N',
          GPSLongitude: '105/1 0/1 0/1',
          GPSLongitudeRef: 'E',
        },
      })
      .toBuffer();
    const before = await sharp(rawWithGps).metadata();
    expect(before.exif).toBeDefined();

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'deepseek-flash',
          choices: [
            {
              message: {
                content:
                  'Có thể là cây cà chua. Chưa thấy dấu hiệu bệnh rõ trong ảnh.',
                annotations: [
                  {
                    type: 'url_citation',
                    url_citation: {
                      url: 'https://example.com/ca-chua',
                      title: 'Nguồn cà chua',
                    },
                  },
                ],
                server_tool_calls: [
                  {
                    calls: [
                      {
                        kind: 'search',
                        status: 'completed',
                        sources: [
                          {
                            title: 'Nguồn từ tool',
                            url: 'https://example.com/ca-chua-tool',
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 15, completion_tokens: 8 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = new DeepSeekProvider(
      new ConfigService({
        AI_BASE_URL: 'https://api.deepseek.com',
        AI_API_KEY: 'test-key',
        AI_TIMEOUT_MS: 5_000,
      }),
      profile,
    );

    const answer = await provider.webImageSearch({
      images: [{ mediaId: 'media-1', mime: 'image/jpeg', data: rawWithGps }],
    });

    expect(answer).toMatchObject({
      text: 'Có thể là cây cà chua. Chưa thấy dấu hiệu bệnh rõ trong ảnh.',
      citations: [
        { title: 'Nguồn cà chua', url: 'https://example.com/ca-chua' },
      ],
      modelVersion: 'deepseek-flash',
    });
    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      model: string;
      thinking: { type: string };
      tools: Array<{ type: string }>;
      response_format?: unknown;
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(request).toMatchObject({
      model: 'deepseek-flash',
      thinking: { type: 'disabled' },
      tools: [{ type: 'deepseek_web_search' }],
    });
    expect(request.response_format).toBeUndefined();
    const serialized = JSON.stringify(request.messages);
    expect(serialized).toContain('data:image/jpeg;base64,');
    expect(serialized).not.toContain('household-1');
    expect(serialized).not.toContain('SecretPhone');
    const sentBase64 = /data:image\/jpeg;base64,([^"]+)/.exec(serialized)?.[1];
    expect(sentBase64).toBeTruthy();
    if (!sentBase64) return;
    const sentMeta = await sharp(Buffer.from(sentBase64, 'base64')).metadata();
    expect(sentMeta.exif).toBeUndefined();
    expect(sentMeta.orientation).toBeUndefined();
  });

  it('dùng tiêu đề "Trang có ảnh tương tự" khi ảnh không có annotation', async () => {
    const image = await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 3,
        background: { r: 1, g: 2, b: 3 },
      },
    })
      .jpeg()
      .toBuffer();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            model: 'deepseek-flash',
            choices: [
              {
                message: {
                  content: 'Có thể là cá koi, thuộc nhóm Sanke hoặc Showa.',
                  server_tool_calls: [
                    {
                      calls: [
                        {
                          sources: [
                            {
                              title: 'Koi page',
                              url: 'https://example.com/koi',
                            },
                            {
                              title: 'Koi page 2',
                              url: 'https://example.com/koi-2',
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
    const provider = new DeepSeekProvider(
      new ConfigService({
        AI_BASE_URL: 'https://api.deepseek.com',
        AI_API_KEY: 'test-key',
        AI_TIMEOUT_MS: 5_000,
      }),
      profile,
    );
    const result = await provider.webImageSearch({
      images: [{ mediaId: 'media-1', mime: 'image/jpeg', data: image }],
    });
    expect(result.citations).toEqual([
      { title: 'Trang có ảnh tương tự', url: 'https://example.com/koi' },
      { title: 'Trang có ảnh tương tự', url: 'https://example.com/koi-2' },
    ]);
  });

  it('voice chỉ đọc annotations, không đọc server_tool_calls làm nguồn', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            model: 'deepseek-flash',
            choices: [
              {
                message: {
                  content: 'Mình chưa có dữ liệu giá heo hơi mới.',
                  server_tool_calls: [
                    {
                      calls: [
                        {
                          sources: [
                            {
                              title: 'Trang tìm kiếm',
                              url: 'https://example.com/a',
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
    const provider = new DeepSeekProvider(
      new ConfigService({
        AI_BASE_URL: 'https://api.deepseek.com',
        AI_API_KEY: 'test-key',
        AI_TIMEOUT_MS: 5_000,
        DEEPSEEK_WEB_SEARCH_ENABLED: 'true',
      }),
      profile,
    );
    const answer = await provider.generateAnswer({
      question: 'Giá heo hơi tuần này?',
      knowledge: [],
      webSearch: true,
    });
    expect(answer.conclusion).toBe('Mình chưa có dữ liệu giá heo hơi mới.');
    expect(answer.webCitations).toBeUndefined();
  });

  it('bật suy luận khi điều phối function và gửi tool_choice required', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'deepseek-flash',
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    function: {
                      name: 'propose_planting',
                      arguments:
                        '{"heard":"tôi muốn chống một đàn gà","speciesText":"gà"}',
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await makeProvider().plan({
      vocabulary: 'Gà, nuôi',
      user: '<<<TRANSCRIPT>>>\ntôi muốn chống một đàn gà\n<<<END_TRANSCRIPT>>>',
      tools: [
        {
          name: 'propose_planting',
          description: 'Đề xuất trồng cây hoặc nuôi con mới',
          parameters: {
            type: 'object',
            properties: { speciesText: { type: 'string' } },
            required: ['speciesText'],
            additionalProperties: false,
          },
        },
      ],
    });

    expect(result.calls).toEqual([
      {
        name: 'propose_planting',
        arguments: {
          heard: 'tôi muốn chống một đàn gà',
          speciesText: 'gà',
        },
      },
    ]);
    const request = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as Record<string, unknown>;
    expect(request.thinking).toEqual({ type: 'enabled' });
    expect(request.reasoning_effort).toBe('low');
    expect(request.tool_choice).toBe('required');
  });

  it('transcribes WAV audio through the DeepSeek tools/asr endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          request_id: 'req-1',
          text: 'Hôm nay tôi tưới rau cải',
          duration_ms: 1800,
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = makeProvider();

    const result = await provider.transcribe(
      Buffer.from('RIFF0000WAVE'),
      'audio/wav',
    );

    expect(result).toMatchObject({
      transcript: 'Hôm nay tôi tưới rau cải',
      modelVersion: 'deepseek-asr',
      promptVersion: 'deepseek-asr.v1',
      provider: 'deepseek',
      providerId: 'deepseek-main',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.deepseek.com/v1/tools/asr',
    );
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer test-key',
    );
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('accepts a base URL that already includes /v1', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: 'Xin chào' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await makeProvider('https://api.deepseek.com/v1').transcribe(
      Buffer.from('OggS'),
      'audio/ogg',
    );

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.deepseek.com/v1/tools/asr',
    );
  });

  it('rejects unsupported audio formats before calling the provider', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      makeProvider().transcribe(Buffer.from('webm'), 'audio/webm'),
    ).rejects.toMatchObject({
      code: 'AI_INPUT_UNSUPPORTED',
      httpStatus: 422,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('synthesizes WAV through DeepSeek tools/tts with allowed voice_id', async () => {
    const audio = Buffer.from('RIFF-WAV');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(audio, {
        status: 200,
        headers: { 'content-type': 'audio/wav' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await makeProvider().synthesize('Xin chào nhà vườn', {
      voice: 'tide',
      speed: 1.25,
    });

    expect(result.audio.equals(audio)).toBe(true);
    expect(result.mime).toBe('audio/wav');
    expect(result.modelVersion).toBe('deepseek-tts');
    expect(result.promptVersion).toBe('deepseek-tts.v1');
    expect(result.provider).toBe('deepseek');
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.deepseek.com/v1/tools/tts',
    );
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/json',
    );
    expect(JSON.parse(String(init.body))).toEqual({
      text: 'Xin chào nhà vườn',
      voice_id: 'tide',
      format: 'wav',
    });
  });

  it('defaults to the stella voice and rejects unsupported voices', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(Buffer.from('RIFF'), {
        status: 200,
        headers: { 'content-type': 'audio/wav' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await makeProvider().synthesize('Xin chào');
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      text: 'Xin chào',
      voice_id: 'stella',
      format: 'wav',
    });

    fetchMock.mockClear();
    await expect(
      makeProvider().synthesize('Xin chào', { voice: 'alloy' }),
    ).rejects.toMatchObject({
      code: 'AI_INPUT_UNSUPPORTED',
      httpStatus: 422,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps provider failure and rate limit responses fail-closed', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: { message: 'content review blocked' } }),
            { status: 400, headers: { 'content-type': 'application/json' } },
          ),
        )
        .mockResolvedValueOnce(new Response(null, { status: 429 })),
    );

    await expect(
      makeProvider().synthesize('Nội dung bị từ chối'),
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_FAILED',
      httpStatus: 503,
    });
    await expect(
      makeProvider().transcribe(Buffer.from('RIFF'), 'audio/wav'),
    ).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
      httpStatus: 503,
    });
  });
});
