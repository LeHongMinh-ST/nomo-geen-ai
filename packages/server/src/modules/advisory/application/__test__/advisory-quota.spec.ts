import { describe, expect, it, vi } from 'vitest';
import type {
  QuotaState,
  TurnCharge,
} from '../../../billing/domain/quota.types.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import type { KnowledgeRepository } from '../../../knowledge/domain/knowledge.repository.js';
import { SPECIES_SEED } from '../../../knowledge/domain/species-catalog.js';
import { AdvisoryService } from '../advisory.service.js';

const exhaustedState: QuotaState = {
  kind: 'QUESTION',
  used: 1,
  limit: 1,
  resetsOn: null,
};

function setup(
  options: { allowed?: boolean; cites?: boolean; modelError?: Error } = {},
) {
  const { allowed = true, cites = true, modelError } = options;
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
  const consume = vi.fn(async () =>
    allowed
      ? { allowed: true as const, charged: true }
      : { allowed: false as const, state: exhaustedState, planCode: null },
  );
  const settle = vi.fn(async () => undefined);
  const recordNoAnswer = vi.fn(async () => undefined);
  const generateAnswer = vi.fn(async () => {
    if (modelError) throw modelError;
    return {
      conclusion: 'Tỉa lá bệnh.',
      steps: ['Tỉa bỏ lá có đốm.'],
      citedKnowledgeIds: cites ? ['k1'] : [],
      modelVersion: 'm',
      promptVersion: 'p',
    };
  });
  const service = new AdvisoryService(
    {} as never,
    {
      getHousehold: async () => ({
        household: { provinceCode: '01', communeCode: '00004' },
      }),
    } as never,
    { recordNoAnswer } as never,
    {
      search: vi.fn(async () => ({
        kbVersion: 'kb',
        retrievalMode: 'lexical' as const,
        chunks: [
          {
            chunkId: 'c1',
            knowledgeItemId: 'k1',
            version: 1,
            title: 'Tài liệu',
            summary: 'Tỉa lá bệnh.',
            excerpt: 'Tỉa lá bệnh.',
            kind: 'CARE_NOTE',
            scope: { speciesIds: ['CROP_TOMATO'] },
          },
        ],
      })),
    },
    catalog,
    { generateAnswer } as never,
    {} as never,
    undefined,
    { consume, refund: vi.fn(), settle, snapshot: vi.fn() } as never,
  );
  const charge: TurnCharge = { ref: 'turn-1', charged: false, answered: false };
  const ask = (question = 'Cà chua bị đốm lá thì làm sao?') =>
    service.generateAnswer(
      { householdId: 'household-1' },
      { question, charge },
    );
  return { ask, charge, consume, generateAnswer, recordNoAnswer };
}

describe('AdvisoryService quota', () => {
  it('charges once before calling the model and marks the turn answered', async () => {
    const { ask, charge, consume, generateAnswer } = setup();
    const answer = await ask();
    expect(consume).toHaveBeenCalledWith({
      householdId: 'household-1',
      kind: 'QUESTION',
      ref: 'turn-1',
    });
    expect(generateAnswer).toHaveBeenCalledOnce();
    expect(charge).toEqual({ ref: 'turn-1', charged: true, answered: true });
    expect(answer.answerKind).toBe('GROUNDED');
    expect(consume.mock.invocationCallOrder[0]).toBeLessThan(
      generateAnswer.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('returns a fallback with quota and never calls the model when exhausted', async () => {
    const { ask, charge, consume, generateAnswer, recordNoAnswer } = setup({
      allowed: false,
    });
    const answer = await ask();
    expect(consume).toHaveBeenCalledOnce();
    expect(generateAnswer).not.toHaveBeenCalled();
    expect(recordNoAnswer).not.toHaveBeenCalled();
    expect(answer).toMatchObject({
      answerKind: 'FALLBACK',
      quota: exhaustedState,
      text: 'Bạn chưa kích hoạt gói dịch vụ. Vui lòng liên hệ quản trị viên NomoGreen để được hỗ trợ.',
    });
    expect(charge).toEqual({ ref: 'turn-1', charged: false, answered: false });
  });

  it('does not count pre-written fallback as an answered model turn', async () => {
    const { ask, charge, recordNoAnswer } = setup({ cites: false });
    const answer = await ask();
    expect(answer.answerKind).toBe('FALLBACK');
    expect(charge.charged).toBe(true);
    expect(charge.answered).toBe(false);
    expect(recordNoAnswer).toHaveBeenCalledOnce();
  });

  it('leaves the turn unanswered and propagates when the model errors', async () => {
    const { ask, charge } = setup({ modelError: new Error('model down') });
    await expect(ask()).rejects.toThrow('model down');
    expect(charge).toEqual({ ref: 'turn-1', charged: true, answered: false });
  });
});
