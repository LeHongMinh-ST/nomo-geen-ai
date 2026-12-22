import { describe, expect, it, vi } from 'vitest';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import type { KnowledgeRepository } from '../../../knowledge/domain/knowledge.repository.js';
import { SPECIES_SEED } from '../../../knowledge/domain/species-catalog.js';
import { AdvisoryService } from '../advisory.service.js';

const unit = (id: string, speciesId: string, status = 'ACTIVE') => ({
  id,
  speciesId,
  status,
});

function setup(options: { chunkSpecies?: string; cites?: boolean } = {}) {
  const { chunkSpecies = 'CROP_TOMATO', cites = true } = options;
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
  const search = vi.fn(async () => ({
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
        scope: { speciesIds: [chunkSpecies] },
      },
    ],
  }));
  const service = new AdvisoryService(
    {} as never,
    {
      getHousehold: async () => ({
        household: { provinceCode: '01', communeCode: '00004' },
      }),
    } as never,
    { recordNoAnswer: vi.fn() } as never,
    { search },
    catalog,
    {
      generateAnswer: async () => ({
        conclusion: 'Tỉa lá bệnh.',
        steps: [],
        citedKnowledgeIds: cites ? ['k1'] : [],
        modelVersion: 'm',
        promptVersion: 'p',
      }),
    } as never,
    {} as never,
  );
  const ask = async (
    question: string,
    units: ReturnType<typeof unit>[] = [],
    extra: { unitId?: string; speciesId?: string } = {},
  ) => {
    const answer = await service.generateAnswer(
      { householdId: 'h' },
      {
        question,
        ...extra,
        contextSnapshot: { units } as unknown as ContextSnapshot,
      },
    );
    const [query] = search.mock.calls[0] as unknown as [
      { speciesIds: string[]; likelySpeciesIds: string[] },
    ];
    return {
      answer,
      speciesIds: query.speciesIds,
      likelySpeciesIds: query.likelySpeciesIds,
    };
  };
  return { ask };
}

describe('AdvisoryService species scope', () => {
  it('prefers the species named in the question over screen and household', async () => {
    const result = await setup().ask(
      'Cà chua bị đốm lá thì làm sao?',
      [unit('u1', 'CROP_CUCUMBER')],
      { speciesId: 'CROP_CUCUMBER' },
    );
    expect(result.speciesIds).toEqual(['CROP_TOMATO']);
    expect(result.likelySpeciesIds).toEqual([]);
    expect(result.answer.text).not.toContain('chưa nêu rõ cây/con');
  });

  it('uses active household species as a hint and says which species the answer covers', async () => {
    const result = await setup().ask('Cây bị vàng lá thì làm sao?', [
      unit('u1', 'CROP_TOMATO'),
      unit('u2', 'CROP_CUCUMBER', 'CLOSED'),
    ]);
    expect(result.speciesIds).toEqual([]);
    expect(result.likelySpeciesIds).toEqual(['CROP_TOMATO']);
    expect(result.answer.answerKind).toBe('GROUNDED');
    expect(result.answer.text).toContain('áp dụng cho: Cà chua.');
  });

  it('narrows the hint to the unit being viewed', async () => {
    const result = await setup().ask(
      'Cây bị vàng lá thì làm sao?',
      [unit('u1', 'CROP_TOMATO'), unit('u2', 'CROP_CUCUMBER')],
      { unitId: 'u2' },
    );
    expect(result.likelySpeciesIds).toEqual(['CROP_CUCUMBER']);
  });

  it('prefers the household species inside a generic name', async () => {
    const question = 'Rau cải bị sâu tơ thì làm sao?';
    const owned = await setup().ask(question, [
      unit('u1', 'CROP_CABBAGE_SWEET'),
      unit('u2', 'CROP_TOMATO'),
    ]);
    expect(owned.speciesIds).toEqual(['CROP_CABBAGE_SWEET']);
  });

  it('asks for the species when no source answers a question without one', async () => {
    const result = await setup({ cites: false }).ask(
      'Cây bị vàng lá thì làm sao?',
    );
    expect(result.answer.answerKind).toBe('FALLBACK');
    expect(result.answer.text).toContain('nêu rõ cây trồng hoặc vật nuôi');
  });
});
