import { describe, expect, it } from 'vitest';
import {
  chunkKnowledgeItem,
  KNOWLEDGE_CHUNKER_VERSION,
} from '../knowledge-chunker.js';

const item = {
  title: 'Tài liệu RAG dài',
  summary: 'Tóm tắt ngắn cho người nông dân.',
  content: [
    { type: 'heading', text: 'Nhận biết' },
    {
      type: 'paragraph',
      text: 'Dấu hiệu A1 xuất hiện trên mặt dưới lá vào sáng sớm. Dấu hiệu A2 là các lỗ nhỏ trên lá non.',
    },
    { type: 'heading', text: 'Xử lý' },
    {
      type: 'paragraph',
      text: 'Bước B1 bắt thủ công và thu gom lá hại. Bước B2 luân canh cây khác họ để giảm nguồn bệnh.',
    },
    { type: 'paragraph', text: 'Bước B3 kiểm tra lại vườn sau 3 ngày.' },
  ],
};

describe('knowledge chunker (#73)', () => {
  it('is deterministic, carries section/version metadata and never loses content', () => {
    const policy = {
      version: KNOWLEDGE_CHUNKER_VERSION,
      maxChars: 130,
      maxTokens: 1000,
      overlapChars: 20,
      maxChunks: 50,
      includeTitleInChunk: true,
    };
    const first = chunkKnowledgeItem(item, policy);
    const second = chunkKnowledgeItem(item, policy);
    expect(first).toEqual(second);
    expect(first.truncated).toBe(false);
    expect(first.chunks.length).toBeGreaterThan(1);
    expect(first.chunks.map((chunk) => chunk.metadata.chunkIndex)).toEqual(
      first.chunks.map((_, index) => index),
    );
    for (const chunk of first.chunks) {
      expect(chunk.metadata.chunkerVersion).toBe(KNOWLEDGE_CHUNKER_VERSION);
      expect(chunk.text.startsWith(item.title)).toBe(true);
      expect(chunk.metadata.charCount).toBe(chunk.text.length);
    }
    const allText = first.chunks.map((chunk) => chunk.text).join('\n');
    for (const marker of [
      'Dấu hiệu A1',
      'Dấu hiệu A2',
      'Bước B1',
      'Bước B2',
      'Bước B3',
    ]) {
      expect(allText).toContain(marker);
    }
    expect(
      first.chunks.some(
        (chunk) =>
          chunk.metadata.section === 'Nhận biết' ||
          chunk.metadata.sections?.includes('Nhận biết'),
      ),
    ).toBe(true);
  });

  it('reports TOO_MANY_CHUNKS instead of silently truncating', () => {
    const result = chunkKnowledgeItem(item, {
      version: KNOWLEDGE_CHUNKER_VERSION,
      maxChars: 80,
      maxTokens: 1000,
      overlapChars: 0,
      maxChunks: 2,
      includeTitleInChunk: true,
    });
    expect(result.truncated).toBe(true);
    expect(result.warnings).toContain('TOO_MANY_CHUNKS');
    expect(result.chunks).toHaveLength(2);
  });
});
