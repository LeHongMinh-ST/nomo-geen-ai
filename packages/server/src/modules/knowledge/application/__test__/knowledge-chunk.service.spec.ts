import type { KnowledgeItem } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import type { KnowledgeChunkIndexPort } from '../../domain/knowledge-search.port.js';
import { KnowledgeChunkService } from '../knowledge-chunk.service.js';

const item = {
  id: '01900000-0000-7000-8000-000000000201',
  status: 'APPROVED',
  version: 1,
} as unknown as KnowledgeItem;

const vector = (() => {
  const values = new Array<number>(1024).fill(0);
  values[0] = 1;
  return values;
})();

const validPayload = {
  embedding: {
    provider: 'voyage',
    model: 'voyage-4',
    dimension: 1024,
    inputType: 'document',
    normalized: true,
    version: '1',
  },
  chunks: [
    {
      chunkIndex: 0,
      text: 'Kiểm tra mặt dưới lá vào sáng sớm.',
      vector,
      metadata: { speciesIds: ['CROP_CABBAGE_SWEET'] },
    },
  ],
};

function makeService(options: { item?: KnowledgeItem } = {}) {
  const repo = {
    findItemById: vi.fn().mockResolvedValue(options.item ?? item),
  } as unknown as KnowledgeRepository;
  const index = {
    upsertChunks: vi.fn().mockResolvedValue({ chunks: 1 }),
  } as unknown as KnowledgeChunkIndexPort;
  return {
    service: new KnowledgeChunkService(repo, index),
    index,
  };
}

describe('KnowledgeChunkService', () => {
  it('validates descriptor/vector and upserts approved chunks', async () => {
    const { service, index } = makeService();
    const result = await service.ingestChunks(item.id, validPayload);
    expect(result.chunks).toBe(1);
    expect(result.knowledgeVersion).toBe(1);
    expect(index.upsertChunks).toHaveBeenCalledWith(
      expect.objectContaining({
        knowledgeItemId: item.id,
        knowledgeVersion: 1,
        descriptor: validPayload.embedding,
        chunks: [
          expect.objectContaining({
            chunkIndex: 0,
            text: validPayload.chunks[0]?.text,
            vector,
          }),
        ],
      }),
    );
  });

  it('rejects unapproved knowledge and mismatched embedding space', async () => {
    const unapproved = makeService({
      item: { ...item, status: 'DRAFT' } as KnowledgeItem,
    });
    await expect(
      unapproved.service.ingestChunks(item.id, validPayload),
    ).rejects.toMatchObject({ code: 'KNOWLEDGE_NOT_APPROVED' });

    const { service } = makeService();
    await expect(
      service.ingestChunks(item.id, {
        ...validPayload,
        embedding: { ...validPayload.embedding, dimension: 512 },
      }),
    ).rejects.toMatchObject({ code: 'EMBEDDING_SPACE_MISMATCH' });
  });
});
