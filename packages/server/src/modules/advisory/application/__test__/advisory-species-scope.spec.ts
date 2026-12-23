import { describe, expect, it, vi } from 'vitest';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import type { KnowledgeRepository } from '../../../knowledge/domain/knowledge.repository.js';
import { SPECIES_SEED } from '../../../knowledge/domain/species-catalog.js';
import { AdvisoryService, type DiagnosisFocus } from '../advisory.service.js';

const unit = (id: string, speciesId: string, status = 'ACTIVE') => ({
  id,
  speciesId,
  status,
});

function setup(
  options: {
    chunkSpecies?: string;
    cites?: boolean;
    conclusion?: string;
    /** Conclusions the model streams before the final answer. */
    drafts?: string[];
  } = {},
) {
  const {
    chunkSpecies = 'CROP_TOMATO',
    cites = true,
    conclusion = 'Tỉa lá bệnh.',
    drafts = [],
  } = options;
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
      generateAnswer: async (
        _input: unknown,
        _context: unknown,
        onDraft?: (draft: unknown) => void,
      ) => {
        const citedKnowledgeIds = cites ? ['k1'] : [];
        for (const text of drafts) {
          onDraft?.({ conclusion: text, steps: [], citedKnowledgeIds });
        }
        return {
          conclusion,
          steps: [],
          citedKnowledgeIds,
          modelVersion: 'm',
          promptVersion: 'p',
        };
      },
    } as never,
    {} as never,
  );
  const ask = async (
    question: string,
    units: ReturnType<typeof unit>[] = [],
    extra: {
      unitId?: string;
      speciesId?: string;
      diagnosis?: DiagnosisFocus;
      onPartial?: (text: string) => void;
    } = {},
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

  const photo: DiagnosisFocus = {
    label: 'Bệnh thán thư',
    confidence: 0.72,
    speciesIds: ['CROP_TOMATO'],
    coveredSpeciesIds: ['CROP_TOMATO', 'CROP_CHILI'],
    knowledgeItemId: 'k1',
    nonChemicalSteps: ['Tránh tưới lên lá.', 'Loại bỏ lá bệnh.'],
  };
  const question = 'Bệnh thán thư chữa như nào';

  it('says the answer rests on the photo and searches its species', async () => {
    const result = await setup().ask(question, [], { diagnosis: photo });
    expect(result.speciesIds).toEqual(['CROP_TOMATO']);
    expect(result.answer.text).toContain(
      'Theo ảnh vừa chẩn đoán: Bệnh thán thư (độ tin cậy 72%). Tỉa lá bệnh.',
    );
    expect(result.answer.text).not.toContain('cách xử lý chung');
  });

  it('gives only non-chemical general advice for a plant it was not written for', async () => {
    const durian = { ...photo, speciesIds: [], cropName: 'sầu riêng' };
    for (const options of [
      { conclusion: 'Phun thuốc trừ nấm cho cây.' },
      { cites: false },
    ]) {
      const { answer } = await setup(options).ask(question, [], {
        diagnosis: durian,
      });
      expect(answer.answerKind).toBe('GROUNDED');
      expect(answer.text).toContain('Tránh tưới lên lá.');
      expect(answer.text).toContain('Loại bỏ lá bệnh.');
      expect(answer.text).toContain('Chưa có hướng dẫn riêng cho sầu riêng');
      expect(answer.text).toContain('Cà chua');
      expect(answer.text).not.toContain('Phun');
    }
  });

  it('does not fill in treatment steps for another kind of question', async () => {
    const { answer } = await setup({ cites: false }).ask(
      'Bệnh thán thư có lây không?',
      [],
      { diagnosis: { ...photo, speciesIds: [] } },
    );
    expect(answer.answerKind).toBe('FALLBACK');
  });

  describe('while the answer is being written', () => {
    const DOSE = 'Tỉa lá bệnh. Pha 50 ml thuốc mỗi bình.';
    const question = 'Cà chua bị đốm lá thì làm sao?';

    it('shows checked sentences, never a dose missing from the source', async () => {
      const onPartial = vi.fn();
      const { answer } = await setup({
        drafts: ['Tỉa lá bệnh.', 'Tỉa lá bệnh.', DOSE],
        conclusion: DOSE,
      }).ask(question, [], { onPartial });
      expect(onPartial.mock.calls).toEqual([['Tỉa lá bệnh.']]);
      expect(answer.answerKind).toBe('FALLBACK');
    });

    it('shows nothing until an approved source is cited', async () => {
      const onPartial = vi.fn();
      await setup({ drafts: ['Tỉa lá bệnh.'], cites: false }).ask(
        question,
        [],
        { onPartial },
      );
      expect(onPartial).not.toHaveBeenCalled();
    });

    it('keeps general photo advice back: it may still be replaced', async () => {
      const onPartial = vi.fn();
      const photoAdvice = { drafts: ['Tỉa lá bệnh.'] };
      await setup(photoAdvice).ask(question, [], {
        onPartial,
        diagnosis: { ...photo, speciesIds: [] },
      });
      expect(onPartial).not.toHaveBeenCalled();
      await setup(photoAdvice).ask(question, [], {
        onPartial,
        diagnosis: photo,
      });
      expect(onPartial.mock.calls).toEqual([
        [
          'Theo ảnh vừa chẩn đoán: Bệnh thán thư (độ tin cậy 72%). Tỉa lá bệnh.',
        ],
      ]);
    });
  });
});
