import { describe, expect, it } from 'vitest';
import { hasQuestionCue } from '../text.util.js';

describe('hasQuestionCue', () => {
  it.each([
    'mai có mưa không nhỉ',
    'không biết mai có mưa không nhỉ',
    'mai có mưa ko ạ',
    'dưa leo hái được chưa nhỉ',
  ])('nhận ra câu hỏi không có dấu hỏi: %s', (text) => {
    expect(hasQuestionCue(text)).toBe(true);
  });

  it.each(['không có ạ', 'tôi không bón nhé', 'năm cân chứ', 'chưa ạ'])(
    'không coi câu trả lời là câu hỏi: %s',
    (text) => {
      expect(hasQuestionCue(text)).toBe(false);
    },
  );
});
