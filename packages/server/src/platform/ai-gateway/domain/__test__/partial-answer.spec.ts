import { describe, expect, it } from 'vitest';
import { partialAnswer } from '../partial-answer.js';

const FULL = JSON.stringify({
  citedKnowledgeIds: ['k1'],
  citedChunkIds: ['c1'],
  conclusion: 'Bón 2.5 kg mỗi sào. Tưới "đẫm" sau khi bón.',
  steps: ['Vun gốc.', 'Tưới nước.'],
});
const upTo = (text: string) =>
  partialAnswer(FULL.slice(0, FULL.indexOf(text) + text.length));

describe('partialAnswer', () => {
  it('chỉ đưa ra câu đã viết xong', () => {
    expect(upTo('"conclusion":"Bón 2')).toBeNull();
    expect(upTo('Bón 2.')).toBeNull();
    expect(upTo('mỗi sào.')).toBeNull();
    expect(upTo('mỗi sào. ')).toEqual({
      conclusion: 'Bón 2.5 kg mỗi sào.',
      steps: [],
      citedKnowledgeIds: ['k1'],
      citedChunkIds: ['c1'],
    });
  });

  it('chỉ đưa ra bước đã viết xong', () => {
    expect(upTo('Vun gốc.')?.steps).toEqual([]);
    expect(upTo('Vun gốc."')?.steps).toEqual(['Vun gốc.']);
    expect(partialAnswer(FULL)?.steps).toEqual(['Vun gốc.', 'Tưới nước.']);
  });

  it('không bao giờ lỗi và chữ chỉ dài thêm, dù cắt ở đâu', () => {
    let previous = '';
    for (let length = 0; length <= FULL.length; length += 1) {
      const draft = partialAnswer(FULL.slice(0, length));
      if (!draft) continue;
      const text = [draft.conclusion, ...draft.steps].join('\n');
      expect(text.startsWith(previous)).toBe(true);
      previous = text;
    }
    expect(previous).toContain('Tưới nước.');
  });
});
