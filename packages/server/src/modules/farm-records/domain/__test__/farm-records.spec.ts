import { describe, expect, it } from 'vitest';
import {
  ALLOWED_SITE_TYPES,
  assertEventAllowed,
  assertFarmLocation,
  assertSiteInput,
  assertStartDate,
  findDuplicateSite,
  mergeProfileProvenance,
  normalizeProfilePatch,
  normalizeSitePatch,
  normalizeUnitPatch,
  withCatalogResetForSpeciesChange,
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

  it('supports VUON sites and validates site/unit patch fields', () => {
    expect(ALLOWED_SITE_TYPES.VUON).toBe(true);
    expect(() =>
      assertSiteInput({ type: 'VUON', name: 'Vườn sau nhà', areaM2: 80 }),
    ).not.toThrow();
    expect(normalizeSitePatch({ type: 'VUON', areaM2: 80 })).toEqual({
      type: 'VUON',
      areaM2: 80,
    });
    expect(normalizeSitePatch({ type: 'CHUONG' })).toEqual({ type: 'CHUONG' });
    expect(normalizeSitePatch({ type: 'AO' })).toEqual({ type: 'AO' });
    expect(() => normalizeSitePatch({ type: 'UNKNOWN' })).toThrow(
      /chưa được hỗ trợ/,
    );
    expect(() => normalizeSitePatch({ areaM2: -1 })).toThrow(/lớn hơn 0/);
    expect(
      normalizeUnitPatch({ areaM2: 12.5, plantCount: 30, status: 'ACTIVE' }),
    ).toEqual({ areaM2: 12.5, plantCount: 30, status: 'ACTIVE' });
    expect(() => normalizeUnitPatch({ areaM2: 0 })).toThrow(/lớn hơn 0/);
    expect(() => normalizeUnitPatch({ plantCount: 1.5 })).toThrow(
      /số nguyên dương/,
    );
    expect(() => normalizeUnitPatch({ status: 'LOST' })).toThrow(
      /không hợp lệ/,
    );
  });

  it('resets catalog identity only when a unit species label changes', () => {
    expect(
      withCatalogResetForSpeciesChange(
        { speciesLabel: 'Cà chua' },
        { speciesLabel: 'Rau lạ' },
      ),
    ).toEqual({
      speciesLabel: 'Rau lạ',
      speciesId: null,
      catalogStatus: 'UNVERIFIED',
    });
    expect(
      withCatalogResetForSpeciesChange(
        { speciesLabel: 'Cà chua' },
        { speciesLabel: 'Cà chua', areaM2: 12 },
      ),
    ).toEqual({ speciesLabel: 'Cà chua', areaM2: 12 });
    expect(
      withCatalogResetForSpeciesChange(
        { speciesLabel: 'Cà chua' },
        { areaM2: 12 },
      ),
    ).toEqual({ areaM2: 12 });
  });

  it('enforces ACTIVE farm location and normalizes profile patches', () => {
    expect(() => assertFarmLocation('ACTIVE', null, null)).toThrow(
      /tỉnh và xã/,
    );
    expect(() => assertFarmLocation('ACTIVE', '01', null)).toThrow(
      /đủ tỉnh và xã/,
    );
    expect(assertFarmLocation('ACTIVE', '01', '00001')).toEqual({
      provinceCode: '01',
      communeCode: '00001',
    });
    expect(assertFarmLocation('ARCHIVED', null, null)).toEqual({
      provinceCode: null,
      communeCode: null,
    });
    const patch = normalizeProfilePatch({
      displayName: '  Vườn nhà Lan ',
      areaM2: 120,
      purpose: null,
      expectedStartAt: '2026-12-20T00:00:00.000Z',
      waterSource: 'giếng khoan',
    });
    expect(patch.displayName).toBe('Vườn nhà Lan');
    expect(patch.purpose).toBeNull();
    expect(patch.expectedStartAt).toBeInstanceOf(Date);
    expect(() => normalizeProfilePatch({ areaM2: -5 })).toThrow(/lớn hơn 0/);
    expect(() => normalizeProfilePatch({ status: 'PAUSED' })).toThrow(
      /không hợp lệ/,
    );
  });

  it('merges profile provenance per field with editor metadata', () => {
    const existing = [
      {
        path: 'areaM2',
        value: 100,
        source: 'default',
        status: 'auto',
      },
      {
        path: 'soilType',
        value: 'đất cát',
        source: 'user_text',
        status: 'confirmed',
      },
    ];
    const merged = mergeProfileProvenance(
      existing,
      [
        {
          path: 'areaM2',
          value: 150,
          source: 'user_text',
          status: 'confirmed',
        },
        {
          path: 'expectedStartAt',
          value: new Date('2026-12-20T00:00:00.000Z'),
          source: 'user_text',
          status: 'confirmed',
        },
      ],
      { updatedAt: '2026-12-18T00:00:00.000Z', updatedBy: 'acc-1' },
    );
    expect(merged).toHaveLength(3);
    expect(merged.find((entry) => entry.path === 'areaM2')).toMatchObject({
      value: 150,
      source: 'user_text',
      status: 'confirmed',
      updatedAt: '2026-12-18T00:00:00.000Z',
      updatedBy: 'acc-1',
    });
    expect(
      merged.find((entry) => entry.path === 'expectedStartAt')?.value,
    ).toBe('2026-12-20T00:00:00.000Z');
  });
});
