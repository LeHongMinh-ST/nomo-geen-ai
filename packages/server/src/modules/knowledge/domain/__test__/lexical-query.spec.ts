import { describe, expect, it } from 'vitest';
import { lexicalQuery } from '../lexical-query.js';
import { mentionsEveryWord } from '../species-matcher.js';

describe('lexicalQuery', () => {
  it.each([
    ['Lúa bị đạo ôn thì phải làm gì?', 'lua dao on'],
    ['Lá cải bị vàng là sao?', 'la cai vang'],
    ['Làm gì?', 'lam gi'],
    ['  ', ''],
  ])('%s → %s', (question, query) =>
    expect(lexicalQuery(question)).toBe(query),
  );
});

describe('mentionsEveryWord', () => {
  it('nhận tên bệnh dù đảo thứ tự, vẫn phân biệt dấu', () => {
    expect(mentionsEveryWord('Lúa bị đạo ôn', 'Đạo ôn lúa')).toBe(true);
    expect(mentionsEveryWord('lua bi dao on', 'Đạo ôn lúa')).toBe(true);
    expect(mentionsEveryWord('Lúa có đào ổn không', 'Đạo ôn lúa')).toBe(false);
  });
});
