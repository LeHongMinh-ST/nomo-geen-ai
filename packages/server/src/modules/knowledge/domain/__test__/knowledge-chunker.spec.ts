import { describe, expect, it } from 'vitest';
import {
  chunkKnowledgeItem,
  DEFAULT_KNOWLEDGE_CHUNKER_POLICY,
  KNOWLEDGE_CHUNKER_VERSION,
  type KnowledgeChunkerPolicy,
  type KnowledgeChunkSource,
} from '../knowledge-chunker.js';

function policy(
  overrides: Partial<KnowledgeChunkerPolicy> = {},
): KnowledgeChunkerPolicy {
  return {
    version: KNOWLEDGE_CHUNKER_VERSION,
    maxChars: 130,
    maxTokens: 1000,
    overlapChars: 20,
    maxChunks: 50,
    includeTitleInChunk: true,
    ...overrides,
  };
}

const item: KnowledgeChunkSource = {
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

const structuredItem: KnowledgeChunkSource = {
  title: 'Quản lý sâu tơ trên cải ngọt',
  summary: 'Theo dõi mặt dưới lá vào sáng sớm và ưu tiên biện pháp thủ công.',
  content: [
    { type: 'heading', text: 'Nhận biết' },
    {
      type: 'paragraph',
      text: 'Dấu hiệu: lỗ nhỏ trên lá non; sâu non màu xanh nhạt.',
    },
    { type: 'heading', text: 'Bảng xử lý' },
    {
      type: 'paragraph',
      text: '| Giai đoạn | Biện pháp |\n| --- | --- |\n| Sáng sớm | Bắt sâu thủ công |\n| Chiều mát | Thu gom lá hại |',
    },
    { type: 'heading', text: 'Danh sách kiểm tra' },
    {
      type: 'paragraph',
      text: '- Kiểm tra mặt dưới lá\n- Thu gom lá hại\n- Ghi chép ngày xử lý',
    },
    {
      section: 'Ghi chú không dấu',
      text: 'Sau to gay lo tren la cai; uu tien bat thu cong.',
    },
  ],
};

function stripTitlePrefix(text: string, title?: string): string {
  if (!title) return text;
  const prefix = `${title}\n`;
  return text.startsWith(prefix) ? text.slice(prefix.length) : text;
}

function expectChunksCoverSource(
  chunks: Array<{ text: string }>,
  source: string,
  title?: string,
): void {
  const target = source.replace(/\s+/g, '');
  const pieces = chunks
    .map((chunk) => stripTitlePrefix(chunk.text, title).replace(/\s+/g, ''))
    .filter(Boolean);
  const failed = new Set<string>();
  const cover = (index: number, covered: number): boolean => {
    if (index === pieces.length) return covered === target.length;
    const key = `${index}:${covered}`;
    if (failed.has(key)) return false;
    const piece = pieces[index] as string;
    const firstStart = Math.max(0, covered - piece.length + 1);
    let start = target.indexOf(piece, firstStart);
    while (start !== -1 && start <= covered) {
      const end = start + piece.length;
      if (end > covered && end <= target.length) {
        if (cover(index + 1, end)) return true;
      }
      start = target.indexOf(piece, start + 1);
    }
    failed.add(key);
    return false;
  };
  expect(cover(0, 0), 'chunks do not cover the source text').toBe(true);
}

function sourceTextOf(item: KnowledgeChunkSource): string {
  const blocks = Array.isArray(item.content)
    ? item.content.map((block) => {
        if (typeof block === 'string') return block;
        if (
          block &&
          typeof block === 'object' &&
          'text' in block &&
          typeof block.text === 'string'
        ) {
          return block.text;
        }
        return '';
      })
    : typeof item.content === 'string'
      ? [item.content]
      : [];
  return [item.summary, ...blocks].join('\n');
}

function longItem(paragraphCount = 85): KnowledgeChunkSource {
  const content: unknown[] = [{ type: 'heading', text: 'Nhận biết sâu tơ' }];
  for (let index = 0; index < paragraphCount; index += 1) {
    content.push({
      type: 'paragraph',
      text: `Đoạn ${index}: ${'Kiểm tra mặt dưới lá vào sáng sớm để phát hiện sâu non và phân sâu. '.repeat(8)}`,
    });
  }
  return {
    title: 'Tài liệu RAG dài',
    summary: 'Tóm tắt ngắn cho người nông dân.',
    content,
  };
}

describe('knowledge chunker (#73)', () => {
  it('is deterministic, carries section/version metadata and never loses content', () => {
    const first = chunkKnowledgeItem(item, policy());
    const second = chunkKnowledgeItem(item, policy());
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

  it('preserves markdown tables, lists, headings and explicit section blocks', () => {
    const configured = policy({ maxChars: 220, overlapChars: 30 });
    const first = chunkKnowledgeItem(structuredItem, configured);
    const second = chunkKnowledgeItem(structuredItem, configured);
    expect(first).toEqual(second);
    expect(first.truncated).toBe(false);
    expect(first.chunks.length).toBeGreaterThan(1);
    for (const chunk of first.chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(configured.maxChars);
      expect(chunk.metadata.chunkerVersion).toBe(KNOWLEDGE_CHUNKER_VERSION);
      expect(chunk.metadata.charCount).toBe(chunk.text.length);
    }
    const joined = first.chunks.map((chunk) => chunk.text).join('\n');
    for (const expected of [
      '| Giai đoạn | Biện pháp |',
      '| --- | --- |',
      '| Sáng sớm | Bắt sâu thủ công |',
      '| Chiều mát | Thu gom lá hại |',
      '- Kiểm tra mặt dưới lá',
      '- Thu gom lá hại',
      '- Ghi chép ngày xử lý',
      'Sau to gay lo tren la cai; uu tien bat thu cong.',
    ]) {
      expect(joined).toContain(expected);
    }
    const sections = first.chunks.flatMap((chunk) => {
      if (chunk.metadata.sections) return chunk.metadata.sections;
      return chunk.metadata.section ? [chunk.metadata.section] : [];
    });
    expect(sections).toEqual(
      expect.arrayContaining([
        'Tóm tắt',
        'Nhận biết',
        'Bảng xử lý',
        'Danh sách kiểm tra',
        'Ghi chú không dấu',
      ]),
    );
  });

  it('preserves Vietnamese with diacritics and without diacritics', () => {
    const diacritics =
      'Sâu tơ phá hại lá non; bà con kiểm tra mặt dưới lá vào sáng sớm.';
    const noDiacritics =
      'Sau to pha hai la non; ba con kiem tra mat duoi la vao sang som.';
    const vietnameseItem: KnowledgeChunkSource = {
      title: 'Hướng dẫn xử lý sâu tơ',
      summary: noDiacritics,
      content: [{ type: 'paragraph', text: diacritics }],
    };
    const configured = policy({ maxChars: 120, overlapChars: 10 });
    const first = chunkKnowledgeItem(vietnameseItem, configured);
    const second = chunkKnowledgeItem(vietnameseItem, configured);
    expect(first).toEqual(second);
    const joined = first.chunks.map((chunk) => chunk.text).join('\n');
    expect(joined).toContain(diacritics);
    expect(joined).toContain(noDiacritics);
  });

  it('retains duplicate paragraphs deterministically', () => {
    const marker = 'DAU-HIEU-LAP';
    const paragraph = `${marker} ${'Kiểm tra mặt dưới lá vào sáng sớm. '.repeat(4)}`;
    const duplicateItem: KnowledgeChunkSource = {
      title: 'Trùng lặp',
      summary: 'Tóm tắt',
      content: [
        { type: 'paragraph', text: paragraph },
        { type: 'paragraph', text: paragraph },
      ],
    };
    const configured = policy({ maxChars: 180, overlapChars: 0 });
    const first = chunkKnowledgeItem(duplicateItem, configured);
    const second = chunkKnowledgeItem(duplicateItem, configured);
    expect(first).toEqual(second);
    const joined = first.chunks.map((chunk) => chunk.text).join('\n');
    expect(joined.split(marker)).toHaveLength(3);
  });

  it('returns no chunks for empty or whitespace-only text', () => {
    const emptyContents: unknown[] = [
      [],
      [{ type: 'paragraph', text: ' \n ' }],
      '   ',
    ];
    for (const content of emptyContents) {
      const result = chunkKnowledgeItem(
        {
          title: 'Tiêu đề có chữ nhưng không có nội dung',
          summary: '   ',
          content,
        },
        policy(),
      );
      expect(result.chunks).toEqual([]);
      expect(result.truncated).toBe(false);
      expect(result.warnings).toEqual([]);
    }
  });

  it('keeps long titles within maxChars while preserving the body text', () => {
    const longTitle = 'Tiêu đề rất dài cho tài liệu tri thức '
      .repeat(20)
      .trim();
    const longHeading = 'Mục rất dài trong nội dung '.repeat(20).trim();
    const body = 'Kiểm tra mặt dưới lá vào sáng sớm. '.repeat(8);
    const longTitleItem: KnowledgeChunkSource = {
      title: longTitle,
      summary: 'Tóm tắt ngắn.',
      content: [
        { type: 'heading', text: longHeading },
        { type: 'paragraph', text: body },
      ],
    };
    const configured = policy({ maxChars: 240, overlapChars: 30 });
    const first = chunkKnowledgeItem(longTitleItem, configured);
    const second = chunkKnowledgeItem(longTitleItem, configured);
    expect(first).toEqual(second);
    expect(first.truncated).toBe(false);
    expect(first.chunks.length).toBeGreaterThan(1);
    for (const chunk of first.chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(configured.maxChars);
      expect(chunk.metadata.title).toBe(longTitle);
      expect(chunk.text.startsWith(longTitle.slice(0, 20))).toBe(true);
    }
    const joined = first.chunks.map((chunk) => chunk.text).join('\n');
    expect(joined).toContain('Kiểm tra mặt dưới lá vào sáng sớm.');
    expect(joined).toContain(longHeading.slice(0, 40).trim());

    const withoutTitle = chunkKnowledgeItem(longTitleItem, {
      ...configured,
      includeTitleInChunk: false,
    });
    for (const chunk of withoutTitle.chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(configured.maxChars);
      expect(chunk.metadata.title).toBe(longTitle);
      expect(chunk.text.startsWith(longTitle.slice(0, 20))).toBe(false);
    }
    expect(withoutTitle.chunks.map((chunk) => chunk.text).join('\n')).toContain(
      'Kiểm tra mặt dưới lá vào sáng sớm.',
    );
  });

  it('chunks long Vietnamese documents into more than 50 deterministic chunks', () => {
    const source = longItem();
    const first = chunkKnowledgeItem(source);
    const second = chunkKnowledgeItem(source);
    expect(first).toEqual(second);
    expect(first.truncated).toBe(false);
    expect(first.warnings).toEqual([]);
    expect(first.chunks.length).toBeGreaterThan(50);
    expect(first.chunks.length).toBeLessThanOrEqual(
      DEFAULT_KNOWLEDGE_CHUNKER_POLICY.maxChunks,
    );
    for (const [index, chunk] of first.chunks.entries()) {
      expect(chunk.metadata.chunkIndex).toBe(index);
      expect(chunk.metadata.chunkerVersion).toBe(KNOWLEDGE_CHUNKER_VERSION);
      expect(chunk.metadata.charCount).toBe(chunk.text.length);
      expect(chunk.text.length).toBeLessThanOrEqual(
        DEFAULT_KNOWLEDGE_CHUNKER_POLICY.maxChars,
      );
    }
    const joined = first.chunks.map((chunk) => chunk.text).join('\n');
    for (let index = 0; index < 85; index += 1) {
      expect(joined).toContain(`Đoạn ${index}:`);
    }
    expectChunksCoverSource(first.chunks, sourceTextOf(source), source.title);
  });

  it('preserves leading punctuation when splitting long text', () => {
    const cases = [
      { leading: '...', text: `...${'abc '.repeat(20)}` },
      { leading: '... ', text: `... ${'abc '.repeat(20)}` },
      { leading: ': ', text: `: ${'ghi chu '.repeat(20)}` },
    ];
    for (const { leading, text } of cases) {
      const punctuationItem: KnowledgeChunkSource = {
        title: 'T',
        summary: '',
        content: [{ type: 'paragraph', text }],
      };
      const result = chunkKnowledgeItem(
        punctuationItem,
        policy({ maxChars: 40, overlapChars: 0, maxChunks: 200 }),
      );
      expect(result.truncated).toBe(false);
      expect(result.chunks.length).toBeGreaterThan(1);
      const joined = result.chunks.map((chunk) => chunk.text).join('\n');
      expect(joined).toContain(leading);
      expectChunksCoverSource(
        result.chunks,
        sourceTextOf(punctuationItem),
        punctuationItem.title,
      );
    }
  });

  it('reports TOO_MANY_CHUNKS instead of silently truncating', () => {
    const result = chunkKnowledgeItem(
      item,
      policy({ maxChars: 80, overlapChars: 0, maxChunks: 2 }),
    );
    expect(result.truncated).toBe(true);
    expect(result.warnings).toContain('TOO_MANY_CHUNKS');
    expect(result.chunks).toHaveLength(2);
    expect(result.chunks.map((chunk) => chunk.metadata.chunkIndex)).toEqual([
      0, 1,
    ]);

    const capped = chunkKnowledgeItem(longItem(), {
      ...DEFAULT_KNOWLEDGE_CHUNKER_POLICY,
      maxChunks: 50,
    });
    expect(capped.truncated).toBe(true);
    expect(capped.warnings).toContain('TOO_MANY_CHUNKS');
    expect(capped.chunks).toHaveLength(50);
    expect(capped.chunks.map((chunk) => chunk.metadata.chunkIndex)).toEqual(
      Array.from({ length: 50 }, (_, index) => index),
    );
  });
});
