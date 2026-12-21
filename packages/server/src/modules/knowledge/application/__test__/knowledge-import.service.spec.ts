import { readFileSync } from 'node:fs';
import type { KnowledgeItem } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import type { KnowledgeService } from '../knowledge.service.js';
import { KnowledgeImportService } from '../knowledge-import.service.js';

const species = [
  { kind: 'SPECIES', code: 'CROP_CABBAGE_SWEET', name: 'Cải ngọt' },
  { kind: 'SPECIES', code: 'CROP_TOMATO', name: 'Cà chua' },
] as never[];
const provinces = [{ kind: 'PROVINCE', code: '01', name: 'Hà Nội' }] as never[];

function makeService(failExternalIds: string[] = []) {
  const existing = new Map<string, KnowledgeItem>();
  const repo = {
    listReferenceEntries: vi.fn(async (kind?: string) =>
      kind === 'SPECIES' ? species : kind === 'PROVINCE' ? provinces : [],
    ),
    findItemByExternalId: vi.fn(
      async (externalId: string) => existing.get(externalId) ?? null,
    ),
  } as unknown as KnowledgeRepository;
  const knowledge = {
    createItem: vi.fn(
      async (_authorId: string, input: Record<string, unknown>) => {
        if (
          typeof input.externalId === 'string' &&
          failExternalIds.includes(input.externalId)
        ) {
          throw new Error('DB_WRITE_FAILED');
        }
        const item = {
          id: `kb-${existing.size + 1}`,
          externalId: input.externalId,
          status: 'DRAFT',
          ...input,
        } as unknown as KnowledgeItem;
        if (typeof input.externalId === 'string') {
          existing.set(input.externalId, item);
        }
        return item;
      },
    ),
    submitForReview: vi.fn(async (id: string) => ({
      id,
      status: 'REVIEW',
    })),
  } as unknown as KnowledgeService;
  return {
    service: new KnowledgeImportService(repo, knowledge),
    repo,
    knowledge,
    existing,
  };
}

const validItem = {
  externalId: 'kb-ext-1',
  kind: 'GUIDE',
  title: 'Tưới rau mùa nắng',
  summary: 'Tưới sáng sớm và kiểm tra độ ẩm đất.',
  content: [{ type: 'paragraph', text: 'Tưới gốc, tránh làm ướt lá.' }],
  scope: { all: true },
  sources: [{ title: 'Nguồn mẫu' }],
};

describe('KnowledgeImportService (#74)', () => {
  it('previews chunk count and reports actionable validation errors without writing', async () => {
    const { service, knowledge } = makeService();
    const preview = await service.preview({
      items: [
        validItem,
        {
          ...validItem,
          externalId: 'kb-bad',
          title: 'Hợp lệ nhưng thiếu nguồn',
          sources: [],
          scope: { regionCodes: ['99'], speciesIds: ['UNKNOWN'] },
        },
      ],
    });
    expect(preview).toMatchObject({ total: 2, valid: 1, invalid: 1 });
    expect(preview.items[0]?.chunkCount).toBeGreaterThan(0);
    expect(preview.items[0]?.chunksPreview.length).toBeGreaterThan(0);
    expect(preview.items[1]?.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('KNOWLEDGE_SOURCES_REQUIRED'),
        'UNKNOWN_REGION:99',
        'UNKNOWN_SPECIES:UNKNOWN',
      ]),
    );
    expect(knowledge.createItem).not.toHaveBeenCalled();
  });

  it('commits DRAFT/REVIEW items idempotently and never auto-approves', async () => {
    const { service, knowledge, repo } = makeService();
    const first = await service.commit(
      { items: [validItem], targetStatus: 'REVIEW' },
      'editor-1',
    );
    expect(first).toMatchObject({ created: 1, skipped: 0, failed: 0 });
    expect(first.items[0]?.knowledgeStatus).toBe('REVIEW');
    expect(knowledge.submitForReview).toHaveBeenCalledWith('kb-1');

    const replay = await service.commit(
      { items: [validItem], targetStatus: 'REVIEW' },
      'editor-1',
    );
    expect(replay.created).toBe(0);
    expect(replay.skipped).toBe(1);
    expect(replay.items[0]?.reason).toBe('EXTERNAL_ID_EXISTS');
    expect(knowledge.createItem).toHaveBeenCalledTimes(1);
    expect(repo.findItemByExternalId).toHaveBeenCalled();
  });

  it('parses JSONL and Markdown imports', async () => {
    const { service } = makeService();
    const jsonl = await service.preview({
      format: 'jsonl',
      content: `${JSON.stringify(validItem)}\n${JSON.stringify({
        ...validItem,
        externalId: 'kb-ext-2',
      })}`,
    });
    expect(jsonl).toMatchObject({ format: 'jsonl', total: 2, valid: 2 });

    const markdown = await service.preview({
      format: 'markdown',
      content: `---\nexternalId: md-1\nkind: CARE_NOTE\nscope: {"all":true}\nsources: [{"title":"Nguồn MD"}]\n---\n# Tưới rau\nTưới sáng sớm để lá khô.\n## Chi tiết\nKiểm tra độ ẩm đất trước khi tưới.`,
    });
    expect(markdown).toMatchObject({ format: 'markdown', total: 1, valid: 1 });
    expect(markdown.items[0]?.title).toBe('Tưới rau');
    expect(markdown.items[0]?.chunkCount).toBeGreaterThan(0);
  });

  it('commits valid rows between failed rows without losing good rows', async () => {
    const { service, knowledge, existing } = makeService(['kb-create-fails']);
    const result = await service.commit(
      {
        targetStatus: 'DRAFT',
        items: [
          validItem,
          {
            externalId: 'kb-schema-bad',
            kind: 'GUIDE',
            title: 'Thiếu nội dung',
          },
          { ...validItem, externalId: 'kb-create-fails' },
          {
            ...validItem,
            externalId: 'kb-sources-bad',
            sources: [],
            scope: { regionCodes: ['99'] },
          },
          { ...validItem, externalId: 'kb-ext-2', title: 'Tưới rau mùa mưa' },
        ],
      },
      'editor-1',
    );

    expect(result).toMatchObject({
      total: 5,
      created: 2,
      skipped: 0,
      failed: 3,
    });
    expect(result.items.map((item) => [item.index, item.status])).toEqual([
      [0, 'created'],
      [1, 'failed'],
      [2, 'failed'],
      [3, 'failed'],
      [4, 'created'],
    ]);
    expect(result.items[0]).toMatchObject({
      externalId: 'kb-ext-1',
      knowledgeStatus: 'DRAFT',
    });
    expect(result.items[2]?.reason).toBe('DB_WRITE_FAILED');
    expect(result.items[3]?.reason).toContain('KNOWLEDGE_SOURCES_REQUIRED');
    expect(result.items[4]).toMatchObject({
      externalId: 'kb-ext-2',
      knowledgeStatus: 'DRAFT',
    });
    expect(knowledge.createItem).toHaveBeenCalledTimes(3);
    expect([...existing.keys()]).toEqual(['kb-ext-1', 'kb-ext-2']);
    expect(existing.get('kb-ext-1')?.status).toBe('DRAFT');
    expect(existing.get('kb-ext-2')?.status).toBe('DRAFT');
  });

  it('commits valid JSONL lines even when another line fails validation', async () => {
    const { service, knowledge } = makeService();
    const result = await service.commit(
      {
        format: 'jsonl',
        content: [
          JSON.stringify(validItem),
          JSON.stringify({
            ...validItem,
            externalId: 'kb-bad-line',
            sources: [],
          }),
          JSON.stringify({ ...validItem, externalId: 'kb-ext-2' }),
        ].join('\n'),
      },
      'editor-1',
    );
    expect(result).toMatchObject({
      total: 3,
      created: 2,
      skipped: 0,
      failed: 1,
    });
    expect(result.items.map((item) => item.status)).toEqual([
      'created',
      'failed',
      'created',
    ]);
    expect(knowledge.createItem).toHaveBeenCalledTimes(2);
  });

  it('previews the sample RAG fixture without errors', async () => {
    const { service, knowledge } = makeService();
    const items = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../prisma/seed-data/knowledge-rag-sample.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as Array<{ externalId: string }>;
    const preview = await service.preview({ items });
    expect(preview).toMatchObject({
      format: 'json',
      targetStatus: 'DRAFT',
      total: items.length,
      valid: items.length,
      invalid: 0,
    });
    expect(preview.total).toBeGreaterThanOrEqual(4);
    expect(preview.items.map((item) => item.externalId)).toEqual(
      items.map((item) => item.externalId),
    );
    for (const item of preview.items) {
      expect(item.ok).toBe(true);
      expect(item.errors).toEqual([]);
      expect(item.chunkCount).toBeGreaterThan(0);
      expect(item.chunksPreview.length).toBeGreaterThan(0);
    }
    expect(knowledge.createItem).not.toHaveBeenCalled();
  });
});
