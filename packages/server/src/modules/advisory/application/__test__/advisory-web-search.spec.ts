import { describe, expect, it, vi } from 'vitest';
import type { TurnCharge } from '../../../billing/domain/quota.types.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import type { KnowledgeRepository } from '../../../knowledge/domain/knowledge.repository.js';
import { SPECIES_SEED } from '../../../knowledge/domain/species-catalog.js';
import { AdvisoryService } from '../advisory.service.js';

type LlmInput = { webSearch?: boolean; knowledge?: unknown[] };

function setup(
  llmAnswer:
    | Record<string, unknown>
    | ((input: LlmInput) => Record<string, unknown>),
  options: {
    chunks?: unknown[];
    quota?: {
      consume: () => Promise<unknown>;
      check?: () => Promise<unknown>;
    };
    weather?: { getCurrent: () => Promise<unknown> };
  } = {},
) {
  const catalog = new ReferenceCatalogService({
    listReferenceEntries: async (kind?: string) =>
      kind === 'SPECIES'
        ? SPECIES_SEED.map((entry) => ({
            ...entry,
            id: entry.code,
            isGeneric: entry.isGeneric ?? false,
            metadata: { domain: entry.domain },
          }))
        : [],
  } as unknown as KnowledgeRepository);
  const recordNoAnswer = vi.fn(async () => undefined);
  const generateAnswer = vi.fn(async (input: LlmInput) =>
    typeof llmAnswer === 'function' ? llmAnswer(input) : llmAnswer,
  );
  const service = new AdvisoryService(
    {} as never,
    {
      getHousehold: async () => ({
        household: {
          displayName: 'Hộ A',
          provinceCode: '01',
          communeCode: '00004',
        },
      }),
    } as never,
    { recordNoAnswer } as never,
    {
      search: vi.fn(async () => ({
        kbVersion: 'none',
        retrievalMode: 'lexical' as const,
        chunks: options.chunks ?? [],
      })),
    },
    catalog,
    {
      generateAnswer,
      supportsWebSearch: () => true,
    } as never,
    {} as never,
    undefined,
    options.quota as never,
    options.weather as never,
  );
  const charge: TurnCharge = {
    ref: 'turn-web',
    charged: false,
    answered: false,
  };
  const ask = (
    question = 'Giá cà chua hôm nay thế nào?',
    extra: Record<string, unknown> = {},
  ) =>
    service.generateAnswer(
      { householdId: 'household-1' },
      { question, charge, ...extra },
    );
  return { ask, charge, generateAnswer, recordNoAnswer };
}

describe('AdvisoryService web search fallback', () => {
  it('uses a guarded web answer when approved knowledge has no chunks', async () => {
    const { ask, charge, generateAnswer, recordNoAnswer } = setup({
      conclusion: 'Giá cà chua hôm nay tăng nhẹ.',
      steps: [],
      citedKnowledgeIds: [],
      webCitations: [
        { url: 'https://example.com/gia-ca-chua', title: 'Giá cà chua' },
      ],
      modelVersion: 'deepseek-flash',
      promptVersion: 'web-prompt.v1',
    });

    const answer = await ask();

    expect(generateAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ webSearch: true, knowledge: [] }),
      expect.anything(),
    );
    expect(answer).toMatchObject({
      answerKind: 'GROUNDED',
      text: 'Giá cà chua hôm nay tăng nhẹ.',
      citations: [
        {
          title: 'Giá cà chua',
          url: 'https://example.com/gia-ca-chua',
          source: 'web',
        },
      ],
      kbVersion: 'web',
    });
    expect(charge).toEqual({ ref: 'turn-web', charged: false, answered: true });
    expect(recordNoAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ reason: 'ANSWERED_FROM_WEB' }),
      }),
    );
  });

  it('hỏi nên bón phân nào: nói loại phân, bỏ câu nêu liều', async () => {
    const { ask } = setup({
      conclusion:
        'Bạn bón lót phân chuồng hoai. Một sào dùng 5,5 kg ure và 700 kg phân chuồng.',
      steps: [],
      citedKnowledgeIds: [],
      webCitations: [{ url: 'https://example.com/phan', title: 'Bón phân' }],
      modelVersion: 'deepseek-flash',
      promptVersion: 'web-prompt.v1',
    });
    expect(await ask('bón phân nào tốt cho cải ngọt')).toMatchObject({
      answerKind: 'GROUNDED',
      text: 'Bạn bón lót phân chuồng hoai.',
    });
  });

  it('tries web after an unrelated chunk produced no valid citations', async () => {
    const ragAnswer = {
      conclusion: 'Mình không có nguồn phù hợp.',
      steps: [],
      citedKnowledgeIds: [],
      modelVersion: 'test-llm',
      promptVersion: 'test-prompt.v1',
    };
    const webAnswer = {
      conclusion: 'Giá cà chua hôm nay tăng nhẹ.',
      steps: [],
      citedKnowledgeIds: [],
      webCitations: [{ url: 'https://example.com/gia', title: 'Giá' }],
      modelVersion: 'deepseek-flash',
      promptVersion: 'web-prompt.v1',
    };
    const { ask, generateAnswer, recordNoAnswer } = setup(
      (input) => (input.webSearch ? webAnswer : ragAnswer),
      {
        chunks: [
          {
            chunkId: 'chunk-1',
            knowledgeItemId: 'kb-1',
            version: 1,
            title: 'Tài liệu cũ',
            summary: 'Không liên quan.',
            excerpt: 'Không liên quan.',
            kind: 'CARE_NOTE',
          },
        ],
      },
    );

    const answer = await ask();

    expect(answer.answerKind).toBe('GROUNDED');
    expect(generateAnswer).toHaveBeenCalledTimes(2);
    expect(recordNoAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ reason: 'ANSWERED_FROM_WEB' }),
      }),
    );
  });

  it('charges the same question ref once when falling back to web after a chunk', async () => {
    const consume = vi.fn(async () => ({ allowed: true, charged: true }));
    const ragAnswer = {
      conclusion: 'Chưa đủ nguồn.',
      steps: [],
      citedKnowledgeIds: [],
      modelVersion: 'test-llm',
      promptVersion: 'test-prompt.v1',
    };
    const webAnswer = {
      conclusion: 'Giá cà chua hôm nay tăng nhẹ.',
      steps: [],
      citedKnowledgeIds: [],
      webCitations: [{ url: 'https://example.com/gia', title: 'Giá' }],
      modelVersion: 'deepseek-flash',
      promptVersion: 'web-prompt.v1',
    };
    const { ask, charge } = setup(
      (input) => (input.webSearch ? webAnswer : ragAnswer),
      {
        chunks: [
          {
            chunkId: 'chunk-1',
            knowledgeItemId: 'kb-1',
            version: 1,
            title: 'Tài liệu cũ',
            summary: 'Không liên quan.',
            excerpt: 'Không liên quan.',
            kind: 'CARE_NOTE',
          },
        ],
        quota: { consume },
      },
    );

    const answer = await ask();

    expect(answer.answerKind).toBe('GROUNDED');
    expect(consume).toHaveBeenCalledTimes(1);
    expect(charge.charged).toBe(true);
    expect(charge.answered).toBe(true);
  });

  it('uses stored local weather instead of calling the LLM', async () => {
    const weather = {
      getCurrent: vi.fn(async () => ({
        available: true,
        snapshot: {
          current: {
            temperature_2m: 24,
            relative_humidity_2m: 75,
            precipitation: 0.5,
            wind_speed_10m: 5,
          },
          daily: [],
        },
        alerts: [],
      })),
    };
    const { ask, generateAnswer } = setup(
      {
        conclusion: 'Không được gọi LLM.',
        steps: [],
        citedKnowledgeIds: [],
      },
      { weather },
    );

    const answer = await ask('Thời tiết hôm nay thế nào?');

    expect(generateAnswer).not.toHaveBeenCalled();
    expect(weather.getCurrent).toHaveBeenCalledWith('household-1');
    expect(answer).toMatchObject({
      answerKind: 'GROUNDED',
      kbVersion: 'weather',
    });
    expect(answer.text).toContain('24°C');
    expect(answer.text).toContain('75%');
  });

  it('uses web for weather at another location and keeps the refusal uncharged', async () => {
    const weather = {
      getCurrent: vi.fn(async () => ({
        available: true,
        snapshot: { current: {}, daily: [] },
        alerts: [],
      })),
    };
    const { ask, generateAnswer } = setup(
      {
        conclusion: 'Ngày mai tại Đà Lạt có mưa nhẹ.',
        steps: [],
        citedKnowledgeIds: [],
        webCitations: [{ url: 'https://example.com/weather', title: 'Dự báo' }],
        modelVersion: 'deepseek-flash',
        promptVersion: 'web-prompt.v1',
      },
      { weather },
    );

    const answer = await ask('Thời tiết Đà Lạt ngày mai thế nào?');

    expect(generateAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ webSearch: true }),
      expect.anything(),
    );
    expect(weather.getCurrent).not.toHaveBeenCalled();
    expect(answer.answerKind).toBe('GROUNDED');
  });

  it('respects planner search_knowledge instead of rerouting a weather phrase', async () => {
    const weather = {
      getCurrent: vi.fn(async () => ({
        available: true,
        snapshot: {
          current: { temperature_2m: 18 },
          daily: [],
        },
        alerts: [],
      })),
    };
    const { ask, generateAnswer, charge } = setup(
      {
        conclusion: 'Khi trời lạnh cần giữ khô và ấm cho gà con.',
        steps: [],
        citedKnowledgeIds: ['kb-1'],
        modelVersion: 'test-llm',
        promptVersion: 'test-prompt.v1',
      },
      {
        chunks: [
          {
            chunkId: 'chunk-1',
            knowledgeItemId: 'kb-1',
            version: 1,
            title: 'Chăm gà con',
            summary: 'Giữ khô và ấm cho gà con.',
            excerpt: 'Giữ khô và ấm cho gà con.',
            kind: 'CARE_NOTE',
          },
        ],
        weather,
      },
    );

    const answer = await ask('Thời tiết lạnh thì chăm gà con thế nào?', {
      skipWeatherDetection: true,
    });

    expect(weather.getCurrent).not.toHaveBeenCalled();
    expect(generateAnswer).toHaveBeenCalled();
    expect(generateAnswer.mock.calls[0]?.[0]).not.toHaveProperty(
      'webSearch',
      true,
    );
    expect(generateAnswer.mock.calls[0]?.[0]).toMatchObject({
      knowledge: [expect.objectContaining({ id: 'kb-1' })],
    });
    expect(answer).toMatchObject({
      answerKind: 'GROUNDED',
      text: 'Khi trời lạnh cần giữ khô và ấm cho gà con.',
      kbVersion: 'none',
    });
    expect(charge.answered).toBe(true);
  });

  it('does not answer another date from today on the planner-bypass weather route', async () => {
    const weather = {
      getCurrent: vi.fn(async () => ({
        available: true,
        snapshot: {
          current: { temperature_2m: 24 },
          daily: [],
        },
        alerts: [],
      })),
    };
    const { ask } = setup(
      {
        conclusion: 'Không được gọi LLM.',
        steps: [],
        citedKnowledgeIds: [],
      },
      { weather },
    );

    const answer = await ask('Thời tiết tháng sau thế nào?');

    expect(answer.answerKind).toBe('FALLBACK');
    expect(answer.text).toContain('chưa có dự báo');
    expect(answer.text).not.toContain('24°C');
  });

  it('uses web when the weather service has no data for the household', async () => {
    const weather = {
      getCurrent: vi.fn(async () => ({
        available: false,
        reason: 'WEATHER_UNAVAILABLE',
        alerts: [],
      })),
    };
    const { ask, generateAnswer } = setup(
      {
        conclusion: 'Hiện chưa có dữ liệu thời tiết cho khu vực này.',
        steps: [],
        citedKnowledgeIds: [],
        webCitations: [{ url: 'https://example.com/weather', title: 'Dự báo' }],
        modelVersion: 'deepseek-flash',
        promptVersion: 'web-prompt.v1',
      },
      { weather },
    );

    const answer = await ask('Thời tiết hôm nay thế nào?');

    expect(weather.getCurrent).toHaveBeenCalledWith('household-1');
    expect(generateAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ webSearch: true }),
      expect.anything(),
    );
    expect(answer.answerKind).toBe('GROUNDED');
  });

  it('checks quota before calling web and returns the quota answer when spent', async () => {
    const consume = vi.fn(async () => ({ allowed: true, charged: true }));
    const check = vi.fn(async () => ({
      allowed: false,
      state: {
        kind: 'QUESTION',
        used: 5,
        limit: 5,
        resetsOn: null,
      },
      planCode: null,
    }));
    const { ask, charge, generateAnswer, recordNoAnswer } = setup(
      {
        conclusion: 'Không được gọi web.',
        steps: [],
        citedKnowledgeIds: [],
      },
      { quota: { consume, check } },
    );

    const answer = await ask();

    expect(check).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'QUESTION' }),
    );
    expect(generateAnswer).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
    expect(charge.answered).toBe(false);
    expect(answer).toMatchObject({
      answerKind: 'FALLBACK',
      quota: { kind: 'QUESTION', used: 5, limit: 5 },
    });
    expect(recordNoAnswer).not.toHaveBeenCalled();
  });

  it('returns the scope refusal from the web prompt without charging quota', async () => {
    const consume = vi.fn(async () => ({ allowed: true, charged: true }));
    const { ask, charge, recordNoAnswer } = setup(
      {
        conclusion:
          'Mình chỉ trả lời về trồng trọt, chăn nuôi, thủy sản và thời tiết.',
        steps: [],
        citedKnowledgeIds: [],
        modelVersion: 'deepseek-flash',
        promptVersion: 'web-prompt.v1',
      },
      { quota: { consume } },
    );

    const answer = await ask('Ai vô địch World Cup?');

    expect(answer.answerKind).toBe('REFUSED');
    expect(answer.text).toContain(
      'trồng trọt, chăn nuôi, thủy sản và thời tiết',
    );
    expect(charge.answered).toBe(false);
    expect(charge.charged).toBe(false);
    expect(consume).not.toHaveBeenCalled();
    expect(recordNoAnswer).not.toHaveBeenCalled();
  });

  it('passes on the question the model asks back, free of charge', async () => {
    const consume = vi.fn(async () => ({ allowed: true, charged: true }));
    const { ask, charge } = setup(
      {
        conclusion:
          'Bạn muốn hỏi gì về nuôi gà: giống, thức ăn hay phòng bệnh?',
        steps: [],
        citedKnowledgeIds: [],
        modelVersion: 'deepseek-flash',
        promptVersion: 'web-prompt.v1',
      },
      {
        quota: {
          consume,
          check: async () => ({ allowed: true }),
        },
      },
    );
    expect(await ask()).toMatchObject({
      answerKind: 'FALLBACK',
      text: 'Bạn muốn hỏi gì về nuôi gà: giống, thức ăn hay phòng bệnh?',
    });
    expect(consume).not.toHaveBeenCalled();
    expect(charge.answered).toBe(false);
  });

  it('rejects a web answer that recommends a chemical or has no citations', async () => {
    const { ask, charge, recordNoAnswer } = setup({
      conclusion: 'Phun thuốc liều 20ml cho cây.',
      steps: [],
      citedKnowledgeIds: [],
      webCitations: [{ url: 'https://example.com', title: 'Nguồn' }],
      modelVersion: 'deepseek-flash',
      promptVersion: 'web-prompt.v1',
    });

    const answer = await ask();

    expect(answer.answerKind).toBe('FALLBACK');
    expect(answer.citations).toEqual([]);
    expect(charge.answered).toBe(false);
    expect(recordNoAnswer).toHaveBeenCalledOnce();
  });
});
