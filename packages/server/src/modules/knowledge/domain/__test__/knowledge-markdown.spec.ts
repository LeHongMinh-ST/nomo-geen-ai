import { describe, expect, it } from 'vitest';
import { parseKnowledgeMarkdownDocument } from '../knowledge-markdown.js';

describe('parseKnowledgeMarkdownDocument', () => {
  it('parses multiline sources with trailing commas and keeps block order', () => {
    const markdown = `---
externalId: "web-doc-p01"
kind: "GUIDE"
title: "Hướng dẫn kỹ thuật"
summary: "Tóm tắt tài liệu."
scope: { "all": true }
sources:
  [
    {
      "title": "Hướng dẫn kỹ thuật",
      "url": "https://example.com/doc.pdf",
      "publisher": "Trung tâm Khuyến nông",
      "accessedAt": "2026-12-22",
    },
  ]
---

### Mở đầu
Đoạn một.
Đoạn hai.

## Phần 2
Đoạn ba.
`;
    const item = parseKnowledgeMarkdownDocument(markdown);
    expect(item).toMatchObject({
      externalId: 'web-doc-p01',
      kind: 'GUIDE',
      title: 'Hướng dẫn kỹ thuật',
      summary: 'Tóm tắt tài liệu.',
      scope: { all: true },
      sources: [
        {
          title: 'Hướng dẫn kỹ thuật',
          url: 'https://example.com/doc.pdf',
          publisher: 'Trung tâm Khuyến nông',
          accessedAt: '2026-12-22',
        },
      ],
    });
    expect(item.content).toEqual([
      { type: 'heading', text: 'Mở đầu' },
      { type: 'paragraph', text: 'Đoạn một.\nĐoạn hai.' },
      { type: 'heading', text: 'Phần 2' },
      { type: 'paragraph', text: 'Đoạn ba.' },
    ]);
  });

  it('supports unquoted frontmatter and derives title/summary from the body', () => {
    const item = parseKnowledgeMarkdownDocument(
      '---\nexternalId: md-1\nkind: CARE_NOTE\nscope: {"all":true}\nsources: [{"title":"Nguồn MD"}]\n---\n# Tưới rau\nTưới sáng sớm để lá khô.\n## Chi tiết\nKiểm tra độ ẩm đất trước khi tưới.',
    );
    expect(item).toMatchObject({
      externalId: 'md-1',
      kind: 'CARE_NOTE',
      title: 'Tưới rau',
      summary: 'Tưới sáng sớm để lá khô.',
      scope: { all: true },
      sources: [{ title: 'Nguồn MD' }],
    });
    expect(item.content).toEqual([
      { type: 'heading', text: 'Chi tiết' },
      { type: 'paragraph', text: 'Kiểm tra độ ẩm đất trước khi tưới.' },
    ]);
  });
});
