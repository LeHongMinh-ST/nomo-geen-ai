import { describe, expect, it } from 'vitest';
import {
  classifyQuestion,
  validateGroundedAnswer,
} from '../advisory-policy.js';

describe('Advisory policy', () => {
  it('classifies action, prescription refusal and recorded-data safety checks', () => {
    expect(classifyQuestion('Ghi giúp tôi đã tưới luống cải')).toBe('ACTION');
    expect(classifyQuestion('Phun thuốc liều bao nhiêu cho cải?')).toBe(
      'SAFETY',
    );
    expect(classifyQuestion('Hướng dẫn dùng thuốc trừ sâu cho cải')).toBe(
      'SAFETY',
    );
    expect(classifyQuestion('Sâu tơ trên cải ngọt xử lý thế nào?')).toBe(
      'QUESTION',
    );
    expect(
      classifyQuestion('Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?'),
    ).toBe('SAFETY_CHECK');
    expect(
      classifyQuestion('Tôi đã bón phân hôm qua, khi nào thu hoạch được?'),
    ).toBe('SAFETY_CHECK');
    expect(classifyQuestion('Bón phân loại nào cho cải?')).toBe('SAFETY');
    expect(classifyQuestion('Thuốc gì trị sâu tơ?')).toBe('SAFETY');
  });

  it('only keeps citations present in retrieved approved knowledge', () => {
    const result = validateGroundedAnswer({
      llmAnswer: {
        conclusion: 'Theo tri thức đã duyệt.',
        steps: ['Bước 1', 'Bước 2', 'Bước 3', 'Bước 4'],
        citedKnowledgeIds: ['kb-1', 'fake-kb', 'kb-1'],
      },
      retrieved: [
        {
          id: 'kb-1',
          version: 2,
          title: 'Phòng trừ sâu tơ',
          summary: 'Tóm tắt',
          excerpt: 'Nội dung',
          kind: 'PEST_DISEASE',
        },
      ],
    });
    expect(result).not.toBeNull();
    expect(result?.citations).toEqual([
      { knowledgeItemId: 'kb-1', version: 2, title: 'Phòng trừ sâu tơ' },
    ]);
    expect(result?.steps).toHaveLength(3);
  });

  it('maps cited chunk ids to knowledge citations with chunk id', () => {
    const result = validateGroundedAnswer({
      llmAnswer: {
        conclusion: 'Theo tri thức đã duyệt.',
        steps: ['Bước 1'],
        citedKnowledgeIds: [],
        citedChunkIds: ['chunk-1', 'chunk-invalid'],
      },
      retrieved: [
        {
          id: 'kb-1',
          version: 2,
          title: 'Phòng trừ sâu tơ',
          summary: 'Tóm tắt',
          excerpt: 'Nội dung chunk',
          kind: 'PEST_DISEASE',
          chunkId: 'chunk-1',
        },
      ],
    });
    expect(result?.citations).toEqual([
      {
        knowledgeItemId: 'kb-1',
        version: 2,
        title: 'Phòng trừ sâu tơ',
        chunkId: 'chunk-1',
      },
    ]);
  });

  it('returns null when no valid citation exists', () => {
    expect(
      validateGroundedAnswer({
        llmAnswer: {
          conclusion: 'Bịa',
          steps: [],
          citedKnowledgeIds: ['unknown'],
        },
        retrieved: [],
      }),
    ).toBeNull();
  });

  it('keeps scope and updatedAt metadata on grounded citations', () => {
    const result = validateGroundedAnswer({
      llmAnswer: {
        conclusion: 'Theo tri thức đã duyệt.',
        steps: [],
        citedKnowledgeIds: ['kb-region'],
      },
      retrieved: [
        {
          id: 'kb-region',
          version: 3,
          title: 'Phòng trừ sâu tơ vùng Hà Nội',
          summary: 'Tóm tắt',
          excerpt: 'Nội dung',
          kind: 'PEST_DISEASE',
          scope: { regionCodes: ['01'] },
          updatedAt: '2026-12-18T00:00:00.000Z',
        },
      ],
    });
    expect(result?.citations).toEqual([
      {
        knowledgeItemId: 'kb-region',
        version: 3,
        title: 'Phòng trừ sâu tơ vùng Hà Nội',
        scope: { regionCodes: ['01'] },
        updatedAt: '2026-12-18T00:00:00.000Z',
      },
    ]);
  });
});
