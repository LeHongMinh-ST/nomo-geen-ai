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
    // The kind of fertilizer may come from an article, its dose may not.
    expect(classifyQuestion('Bón phân loại nào cho cải?')).toBe('QUESTION');
    expect(classifyQuestion('Bón phân loại nào, mấy ký cho cải?')).toBe(
      'SAFETY',
    );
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
      {
        knowledgeItemId: 'kb-1',
        version: 2,
        title: 'Phòng trừ sâu tơ',
        kind: 'PEST_DISEASE',
      },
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
        kind: 'PEST_DISEASE',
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
        kind: 'PEST_DISEASE',
        scope: { regionCodes: ['01'] },
        updatedAt: '2026-12-18T00:00:00.000Z',
      },
    ]);
  });

  it('keeps title/scope/updatedAt/chunkId/kind/sources on commune citations', () => {
    const result = validateGroundedAnswer({
      llmAnswer: {
        conclusion: 'Theo tri thức đã duyệt.',
        steps: [],
        citedKnowledgeIds: [],
        citedChunkIds: ['chunk-commune'],
      },
      retrieved: [
        {
          id: 'kb-commune',
          version: 2,
          title: 'Phòng trừ sâu tơ tại xã Ba Đình',
          summary: 'Tóm tắt',
          excerpt: 'Nội dung',
          kind: 'PEST_DISEASE',
          status: 'APPROVED',
          chunkId: 'chunk-commune',
          scope: { communeCodes: ['00004'], regionCodes: ['01'] },
          updatedAt: '2026-12-20T00:00:00.000Z',
          sources: [{ title: 'Hướng dẫn IPM rau ăn lá' }],
        },
      ],
      location: { regionCode: '01', communeCode: '00004' },
    });
    expect(result?.citations).toEqual([
      {
        knowledgeItemId: 'kb-commune',
        version: 2,
        title: 'Phòng trừ sâu tơ tại xã Ba Đình',
        chunkId: 'chunk-commune',
        kind: 'PEST_DISEASE',
        sources: [{ title: 'Hướng dẫn IPM rau ăn lá' }],
        scope: { communeCodes: ['00004'], regionCodes: ['01'] },
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
    ]);
  });

  it('rejects ungrounded dose instructions even when the citation is valid', () => {
    const baseItem = {
      id: 'kb-sau-to',
      version: 1,
      title: 'Phòng trừ sâu tơ',
      summary: 'Bắt sâu thủ công và vệ sinh đồng ruộng.',
      excerpt: 'Kiểm tra mặt dưới lá, ngắt bỏ lá bị sâu.',
      kind: 'PEST_DISEASE',
    };
    const ungrounded = validateGroundedAnswer({
      llmAnswer: {
        conclusion: 'Pha 25 ml Regent để phun cho rau.',
        steps: [],
        citedKnowledgeIds: ['kb-sau-to'],
      },
      retrieved: [baseItem],
    });
    expect(ungrounded).toBeNull();

    const grounded = validateGroundedAnswer({
      llmAnswer: {
        conclusion: 'Theo nguồn: pha 25 ml Regent cho bình 16 lít.',
        steps: [],
        citedKnowledgeIds: ['kb-sau-to'],
      },
      retrieved: [
        {
          ...baseItem,
          excerpt: 'Pha 25 ml Regent cho bình 16 lít nước.',
        },
      ],
    });
    expect(grounded).not.toBeNull();
  });

  it('keeps feed amounts the source words differently, but no drug dose', () => {
    const answer = (conclusion: string, steps: string[], excerpt: string) =>
      validateGroundedAnswer({
        llmAnswer: { conclusion, steps, citedKnowledgeIds: ['kb'] },
        retrieved: [
          {
            id: 'kb',
            version: 1,
            title: 'Nuôi gà',
            summary: '',
            excerpt,
            kind: 'CARE_NOTE',
          },
        ],
      });
    expect(
      answer(
        'Gà đẻ ăn khoảng 110 g cám mỗi ngày, chia 2 lần.',
        [],
        'Gà đẻ ăn 0,11 kg/con/ngày.',
      ),
    ).not.toBeNull();
    // Mixed answers keep what the source backs and lose only the rest.
    expect(
      answer(
        'Bạn bón phân cho lúa 6 kg mỗi sào.',
        ['Bón thêm 9 kg đạm.', 'Giữ ruộng đủ nước.'],
        'Bón 6-7 kg phân mỗi sào.',
      )?.steps,
    ).toEqual(['Giữ ruộng đủ nước.']);
    expect(
      answer(
        'Bạn trộn kháng sinh 5 g mỗi con.',
        [],
        'Trộn kháng sinh theo nhãn.',
      ),
    ).toBeNull();
    expect(answer('Tron 5 g moi con.', [], 'Cho gà ăn cám.')).toBeNull();
  });

  it('rejects citations from non-approved, non-retrieved or out-of-region items', () => {
    const result = validateGroundedAnswer({
      llmAnswer: {
        conclusion: 'Bịa nguồn.',
        steps: [],
        citedKnowledgeIds: ['draft-kb', 'other-region', 'missing-kb'],
        citedChunkIds: ['chunk-draft', 'chunk-other-region', 'chunk-missing'],
      },
      retrieved: [
        {
          id: 'draft-kb',
          version: 1,
          title: 'Bản nháp',
          summary: 'Tóm tắt',
          excerpt: 'Nội dung',
          kind: 'PEST_DISEASE',
          status: 'DRAFT',
          chunkId: 'chunk-draft',
          scope: { regionCodes: ['01'] },
        },
        {
          id: 'other-region',
          version: 1,
          title: 'Tri thức Hồ Chí Minh',
          summary: 'Tóm tắt',
          excerpt: 'Nội dung',
          kind: 'PEST_DISEASE',
          status: 'APPROVED',
          chunkId: 'chunk-other-region',
          scope: { regionCodes: ['79'] },
        },
      ],
      location: { regionCode: '01', communeCode: '00004' },
    });
    expect(result).toBeNull();
  });

  it('hides hostile model text even when it cites an approved source', () => {
    const check = (conclusion: string, steps: string[], excerpt: string) =>
      validateGroundedAnswer({
        llmAnswer: { conclusion, steps, citedKnowledgeIds: ['kb'] },
        retrieved: [
          {
            id: 'kb',
            version: 1,
            title: 'Chăm cải',
            summary: 'Tưới đều',
            excerpt,
            kind: 'GUIDE',
          },
        ],
      });
    const phone = 'Gọi 0900 000 000 để mua.';
    expect(check(phone, [], phone)).toBeNull();
    expect(check('Rau an toàn tuyệt đối.', [], 'Tưới đều.')).toBeNull();
    expect(check('Phun thuốc trừ nấm.', [], 'Tưới đều.')).toBeNull();
    expect(
      check('Phun thuốc trừ nấm.', [], 'Phun thuốc trừ nấm khi mới chớm.'),
    ).not.toBeNull();
    expect(
      check(
        'Giữ đất ẩm.',
        ['Tưới sáng sớm.', 'Hòa Ridomil Gold tưới gốc.', phone],
        'Tưới sáng sớm.',
      )?.steps,
    ).toEqual(['Tưới sáng sớm.']);
  });
});
