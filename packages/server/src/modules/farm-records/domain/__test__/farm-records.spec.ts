import { describe, expect, it } from 'vitest';
import {
  assertEventAllowed,
  assertStartDate,
  findDuplicateSite,
} from '../farm-records.js';

describe('FarmRecords domain policies', () => {
  it('detects duplicate site within tolerance', () => {
    const duplicate = findDuplicateSite(
      { type: 'LUONG', name: 'Luống cải ngọt', areaM2: 10.2 },
      [
        {
          id: 'site-1',
          type: 'LUONG',
          name: 'luống cải ngọt',
          areaM2: 10,
        },
      ],
    );
    expect(duplicate?.id).toBe('site-1');
  });

  it('rejects chemical fields in MVP-1 events', () => {
    expect(() =>
      assertEventAllowed('WATERING', { note: 'tưới buổi sáng' }),
    ).not.toThrow();
    expect(() => assertEventAllowed('WATERING', { pesticide: 'abc' })).toThrow(
      /thuốc|hóa chất/i,
    );
    expect(() => assertEventAllowed('CHEMICAL_SPRAY', {})).toThrow(
      /chưa được hỗ trợ/,
    );
  });

  it('rejects far-future start date', () => {
    const now = new Date('2026-12-17T00:00:00.000Z');
    expect(() =>
      assertStartDate(new Date('2026-12-18T00:00:00.000Z'), now),
    ).not.toThrow();
    expect(() =>
      assertStartDate(new Date('2026-12-20T00:00:00.000Z'), now),
    ).toThrow(/tương lai|vượt quá/i);
  });
});
