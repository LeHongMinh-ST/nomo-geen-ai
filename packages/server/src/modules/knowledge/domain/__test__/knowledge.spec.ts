import { describe, expect, it } from 'vitest';
import {
  assertCanApprove,
  relevanceScore,
  scopeLevel,
  scopeMatches,
  scopeSpecificity,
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

  it('matches commune scope and ranks commune < province < national', () => {
    const commune = { communeCodes: ['00004'], regionCodes: ['01'] };
    expect(
      scopeMatches(commune, { regionCode: '01', communeCode: '00004' }),
    ).toBe(true);
    expect(
      scopeMatches(commune, { regionCode: '01', communeCode: '00005' }),
    ).toBe(false);
    expect(scopeMatches({ regionCodes: ['01'] }, { regionCode: '79' })).toBe(
      false,
    );
    expect(scopeLevel(commune)).toBe('COMMUNE');
    expect(scopeLevel({ regionCodes: ['01'] })).toBe('PROVINCE');
    expect(scopeLevel({ all: true })).toBe('NATIONAL');
    expect(scopeLevel({ speciesIds: ['CROP_CABBAGE_SWEET'] })).toBe('NATIONAL');
    expect(scopeSpecificity(commune)).toBeLessThan(
      scopeSpecificity({ regionCodes: ['01'] }),
    );
    expect(scopeSpecificity({ regionCodes: ['01'] })).toBeLessThan(
      scopeSpecificity({ all: true }),
    );
    expect(
      scopeSpecificity({ speciesIds: ['CROP_CABBAGE_SWEET'] }),
    ).toBeGreaterThan(
      scopeSpecificity({
        regionCodes: ['01'],
        speciesIds: ['CROP_CABBAGE_SWEET'],
      }),
    );
    expect(
      scopeSpecificity({ speciesIds: ['CROP_CABBAGE_SWEET'] }),
    ).toBeLessThan(scopeSpecificity({ all: true }));
    expect(
      scopeSpecificity({
        regionCodes: ['01'],
        speciesIds: ['CROP_CABBAGE_SWEET'],
      }),
    ).toBeLessThan(scopeSpecificity({ regionCodes: ['01'] }));
    expect(
      scopeSpecificity({
        communeCodes: ['00004'],
        regionCodes: ['01'],
        speciesIds: ['CROP_CABBAGE_SWEET'],
      }),
    ).toBeLessThan(
      scopeSpecificity({ communeCodes: ['00004'], regionCodes: ['01'] }),
    );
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
