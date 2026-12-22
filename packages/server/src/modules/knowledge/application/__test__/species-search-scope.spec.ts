import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { EmbeddingPort } from '../../../../shared/vector/embedding.types.js';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import type { KnowledgeSearchQuery } from '../../domain/knowledge-search.port.js';
import { prepareNorthVietnamDataset } from '../../domain/north-vietnam-dataset.js';
import { SPECIES_SEED } from '../../domain/species-catalog.js';
import { KnowledgeSearchService } from '../knowledge-search.service.js';
import { ReferenceCatalogService } from '../reference-catalog.service.js';

const read = (name: string) =>
  readFileSync(
    new URL(
      `../../../../../prisma/seed-data/north-vietnam/${name}`,
      import.meta.url,
    ),
    'utf8',
  );
const profiles = (name: string) =>
  (JSON.parse(read(name)) as { profiles: unknown[] }).profiles;

const prepared = prepareNorthVietnamDataset(
  JSON.parse(read('sources.json')) as unknown[],
  (JSON.parse(read('species.json')) as { species: unknown[] }).species,
  [
    ...profiles('crop-diseases.json'),
    ...profiles('livestock-diseases.json'),
    ...profiles('aqua-diseases.json'),
  ],
);
const { dataset } = prepared;
const items = prepared.artifacts.map((artifact) => ({
  id: artifact.knowledgeItemId,
  title: artifact.title,
  summary: artifact.summary,
  content: artifact.content,
  scope: artifact.scope,
  kind: 'PEST_DISEASE',
  status: 'APPROVED',
  version: 1,
  sources: [],
  validFrom: null,
  validTo: null,
  updatedAt: new Date('2026-12-01T00:00:00Z'),
}));
const artifactIdByDisease = new Map(
  prepared.artifacts.map((artifact) => [
    artifact.disease.externalId,
    artifact.knowledgeItemId,
  ]),
);
const itemId = (externalId: string) =>
  artifactIdByDisease.get(externalId) ?? `missing:${externalId}`;

const byCode = new Map(
  [...SPECIES_SEED, ...dataset.species].map((entry) => [
    entry.code,
    {
      id: entry.code,
      code: entry.code,
      name: entry.name,
      aliases: entry.aliases,
      isGeneric: 'isGeneric' in entry && entry.isGeneric === true,
      metadata: { domain: entry.domain },
    },
  ]),
);
const catalog = new ReferenceCatalogService({
  listReferenceEntries: async () => [...byCode.values()],
} as unknown as KnowledgeRepository);

/** Item ids the search is allowed to use, captured at the index boundary. */
async function searchable(query: KnowledgeSearchQuery): Promise<string[]> {
  let ids: string[] = [];
  const service = new KnowledgeSearchService(
    { findApprovedItems: async () => items } as unknown as KnowledgeRepository,
    {
      upsertChunks: async () => ({ chunks: 0 }),
      vectorSearch: async () => [],
      lexicalSearch: async (input) => {
        ids = input.knowledgeItemIds;
        return [];
      },
    },
    {
      embed: async () => {
        throw new Error('no embedding');
      },
    } as unknown as EmbeddingPort,
    { rerank: async () => Promise.reject(new Error('no rerank')) },
  );
  await service.search(query);
  return ids;
}

const resolved = async (text: string) =>
  (await catalog.resolveSpeciesText(text)).map((item) => item.speciesId).sort();

describe('species scope of knowledge questions', () => {
  beforeAll(() => expect(items).toHaveLength(75));

  it('keeps the expected document searchable for every golden query', async () => {
    const lost: string[] = [];
    for (const line of read('vector-db/golden-queries.jsonl')
      .trim()
      .split('\n')) {
      const golden = JSON.parse(line) as {
        query: string;
        expectedExternalIds: string[];
      };
      const species = await catalog.resolveQuestionSpecies(golden.query);
      const ids = await searchable({
        question: golden.query,
        speciesIds: [...species.speciesIds, ...species.groupSpeciesIds],
      });
      if (!golden.expectedExternalIds.every((id) => ids.includes(itemId(id)))) {
        lost.push(golden.query);
      }
      expect(ids.length).toBeLessThan(items.length / 2);
    }
    expect(lost).toEqual([]);
  });

  it.each([
    ['Lúa bị đạo ôn xử lý thế nào?', ['CROP_RICE']],
    ['lua bi dao on xu ly the nao', ['CROP_RICE']],
    ['Gà bị tiêu chảy trắng', ['LIVESTOCK_CHICKEN']],
    ['Gà tây bị ủ rũ', ['LIVESTOCK_TURKEY']],
    ['Lá có vết thoi tâm xám', []],
    ['Thời tiết hôm nay thế nào?', []],
    ['Kiểm tra độ ẩm đất', []],
    ['kiem tra cai ngot', ['CROP_CABBAGE_SWEET']],
    ['Bón phân bò cho cà chua', ['CROP_TOMATO']],
    ['Cà chua và dưa chuột bị sương mai', ['CROP_CUCUMBER', 'CROP_TOMATO']],
    ['Rau cải bắp bị sâu', ['CROP_CABBAGE']],
    ['Rau cải bị sâu', ['CROP_GENERIC_LEAFY']],
  ])('resolves "%s"', async (text, expected) => {
    expect(await resolved(text)).toEqual(expected);
  });

  it('marks names typed without diacritics as uncertain when they are common words', async () => {
    expect(await catalog.resolveSpeciesText('lam sao de cay khoe')).toEqual([
      expect.objectContaining({ speciesId: 'LIVESTOCK_GOAT', uncertain: true }),
      expect.objectContaining({
        speciesId: 'LIVESTOCK_CRICKET',
        uncertain: true,
      }),
    ]);
    expect(await catalog.resolveQuestionSpecies('lam sao de cay khoe')).toEqual(
      {
        speciesIds: [],
        groupSpeciesIds: [],
        uncertainSpeciesIds: ['LIVESTOCK_GOAT', 'LIVESTOCK_CRICKET'],
        unknownSpecies: false,
      },
    );
  });

  it('widens a generic name to its group without choosing one species', async () => {
    const leafy = await catalog.resolveQuestionSpecies('Rau cải bị sâu tơ');
    expect(leafy.speciesIds).toEqual([]);
    expect(leafy.groupSpeciesIds.sort()).toEqual([
      'CROP_BOK_CHOY',
      'CROP_CABBAGE',
      'CROP_CABBAGE_SWEET',
      'CROP_MUSTARD_GREEN',
    ]);
    const soil = await catalog.resolveQuestionSpecies('Cải tạo đất thế nào?');
    expect(soil.groupSpeciesIds).toEqual([]);
  });

  it('without a species uses household species and knowledge named in the question', async () => {
    const question = 'Bệnh đạo ôn xử lý thế nào?';
    expect(await searchable({ question })).toEqual([itemId('crop-rice-blast')]);

    const ids = await searchable({
      question: 'Cây bị vàng lá thì làm sao?',
      likelySpeciesIds: ['CROP_ORANGE'],
    });
    expect(ids).toContain(itemId('crop-citrus-greening'));
    expect(ids).not.toContain(itemId('crop-rice-blast'));
  });

  it.each([
    ['Cà phê bị gỉ sắt xử lý sao?', true],
    ['Bệnh gỉ sắt trên cây cà phê xử lý sao?', true],
    ['Vườn nhà tôi bị gỉ sắt xử lý sao?', false],
    ['Bệnh gỉ sắt xử lý sao?', false],
    ['Đậu tương bị gỉ sắt xử lý sao?', false],
  ])(
    'detects a species outside the catalog in "%s"',
    async (question, unknown) => {
      const species = await catalog.resolveQuestionSpecies(question);
      expect(species.unknownSpecies).toBe(unknown);
      const ids = await searchable({
        question,
        speciesIds: species.speciesIds,
        likelySpeciesIds: ['CROP_SOYBEAN'],
        unknownSpecies: species.unknownSpecies,
      });
      expect(ids.includes(itemId('crop-soybean-rust'))).toBe(!unknown);
    },
  );

  it('never adds another species when the question names one', async () => {
    const ids = await searchable({
      question: 'Lúa bị phấn trắng xử lý thế nào?',
      speciesIds: ['CROP_RICE'],
      likelySpeciesIds: ['CROP_MANGO'],
    });
    const allowed = items.filter((item) => ids.includes(item.id));
    expect(allowed.length).toBeGreaterThan(0);
    expect(
      allowed.every((item) => item.scope.speciesIds.includes('CROP_RICE')),
    ).toBe(true);
  });
});
