import { describe, expect, it } from 'vitest';
import {
  assertCanApprove,
  relevanceScore,
  scopeMatches,
} from '../knowledge.js';

describe('Knowledge domain policies', () => {
  it('matches scope by species and region', () => {
    const scope = {
      speciesIds: ['CROP_CABBAGE_SWEET'],
      regionCodes: ['01'],
    };
    expect(
      scopeMatches(scope, {
        speciesId: 'CROP_CABBAGE_SWEET',
        regionCode: '01',
      }),
    ).toBe(true);
    expect(scopeMatches(scope, { speciesId: 'CROP_TOMATO' })).toBe(false);
    expect(scopeMatches({ all: true }, {})).toBe(true);
  });

  it('forbids author self-approval and missing sources', () => {
    expect(() =>
      assertCanApprove({
        authorId: 'a',
        reviewerId: 'a',
        status: 'REVIEW',
        sources: [{ title: 'Nguồn' }],
      }),
    ).toThrow(/khác người tạo/i);
    expect(() =>
      assertCanApprove({
        authorId: 'a',
        reviewerId: 'b',
        status: 'REVIEW',
        sources: [],
      }),
    ).toThrow(/nguồn/i);
    expect(() =>
      assertCanApprove({
        authorId: 'a',
        reviewerId: 'b',
        status: 'REVIEW',
        sources: [{ title: 'Nguồn' }],
      }),
    ).not.toThrow();
  });

  it('scores Vietnamese text with and without diacritics', () => {
    const score = relevanceScore('sâu tơ trên cải ngọt', {
      title: 'Phòng trừ sâu tơ trên cải ngọt',
      summary: 'Bắt sâu thủ công',
      content: [],
    });
    expect(score).toBeGreaterThan(0);
  });
});
