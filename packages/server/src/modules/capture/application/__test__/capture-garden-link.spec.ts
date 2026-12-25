import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import type { SiteLike } from '../../../farm-records/domain/farm-records.js';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import { markSlotDeferred } from '../../domain/household-planner.js';
import {
  applySiteChoice,
  borrowHomeLocation,
  linkGardenDrafts,
  namesPlace,
} from '../drafting/capture-garden-link.js';
import {
  describeDrafts,
  pastDateFromText,
} from '../drafting/capture-support.js';
import { farm } from './draft-fixtures.js';

const now = new Date('2026-12-22T03:00:00.000Z');

function draft(
  entityType: CaptureDraftInput['entityType'],
  payload: Record<string, unknown>,
  paths: string[] = [],
): CaptureDraftInput {
  return {
    operation: 'CREATE',
    entityType,
    payload: { intent: 'create_crop_planting', ...payload },
    fieldProvenance: paths.map((path) => ({
      path,
      value: payload[path],
      source: 'default' as const,
      status: 'auto' as const,
    })),
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
}

function planting(areaM2?: number, ref = '1') {
  return [
    draft(
      'SITE',
      {
        localRef: `site-${ref}`,
        siteType: 'LUONG',
        name: 'Luống Cải ngọt',
        ...(areaM2 ? { areaM2 } : {}),
      },
      ['name'],
    ),
    draft('PRODUCTION_UNIT', {
      localRef: `unit-${ref}`,
      siteRef: `site-${ref}`,
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
      catalogStatus: 'VERIFIED',
      startDate: '2026-12-15T00:00:00.000Z',
    }),
    draft(
      'EVENT_LOG',
      {
        eventType: 'planting',
        unitRef: `unit-${ref}`,
        siteRef: `site-${ref}`,
        occurredAt: now.toISOString(),
      },
      ['occurredAt'],
    ),
  ];
}

const bed: SiteLike = {
  id: 'bed-1',
  type: 'LUONG',
  name: 'Luống Cải ngọt',
  areaM2: 20,
};

describe('linkGardenDrafts', () => {
  it('dates the planting entry on the day the crop was planted', () => {
    const drafts = planting(20);
    linkGardenDrafts(drafts, { areaM2: null, sites: [] }, now);
    expect(drafts[2]?.payload).toMatchObject({
      occurredAt: '2026-12-15T00:00:00.000Z',
      timePrecision: 'DAY',
    });
  });

  it('keeps an entry date the farmer corrected', () => {
    const drafts = planting(20);
    const entry = drafts[2]?.fieldProvenance[0];
    if (entry) entry.source = 'user_text';
    linkGardenDrafts(drafts, { areaM2: null, sites: [] }, now);
    expect(drafts[2]?.payload.occurredAt).toBe(now.toISOString());
  });

  it('warns when the places outgrow the garden, and clears it once fixed', () => {
    const drafts = planting(40);
    const garden = { areaM2: 50, sites: [{ ...bed, name: 'Luống Rau dền' }] };
    linkGardenDrafts(drafts, garden, now);
    expect(drafts[0]?.warnings).toEqual([
      'Tổng diện tích nơi trồng, nuôi (60 m²) đang lớn hơn diện tích vườn (50 m²). Bạn kiểm tra lại giúp mình.',
    ]);
    expect(describeDrafts(drafts)).toContain('đang lớn hơn diện tích vườn');
    if (drafts[0]) drafts[0].payload.areaM2 = 30;
    linkGardenDrafts(drafts, garden, now);
    expect(drafts[0]?.warnings).toEqual([]);
  });

  it('checks against the garden area said in the same sentence', () => {
    const drafts = [draft('FARM_PROFILE', { areaM2: 15 }), ...planting(20)];
    linkGardenDrafts(drafts, { areaM2: null, sites: [] }, now);
    expect(drafts[0]?.warnings).toHaveLength(1);
  });

  it('asks before duplicating a place, then reuses it', () => {
    const drafts = planting();
    const garden = { areaM2: null, sites: [bed] };
    linkGardenDrafts(drafts, garden, now);
    expect(refreshMissingRequired(drafts)).toEqual(['siteChoice']);
    expect(applySiteChoice(drafts, 'ờ')).toBe(false);
    expect(applySiteChoice(drafts, 'ghi vào nơi đang có')).toBe(true);
    linkGardenDrafts(drafts, garden, now);
    expect(refreshMissingRequired(drafts)).toEqual([]);
    expect(drafts[0]?.payload).toMatchObject({
      reuseSiteId: 'bed-1',
      name: 'Luống Cải ngọt',
      areaM2: 20,
    });
  });

  it('numbers a new place instead of repeating the name', () => {
    const drafts = planting();
    const garden = { areaM2: null, sites: [bed] };
    linkGardenDrafts(drafts, garden, now);
    applySiteChoice(drafts, 'site_new', 'Tạo nơi mới');
    linkGardenDrafts(drafts, garden, now);
    linkGardenDrafts(drafts, garden, now);
    expect(refreshMissingRequired(drafts)).toEqual([]);
    expect(drafts[0]?.payload.name).toBe('Luống Cải ngọt 2');
  });

  it('numbers two beds of the same crop said in one sentence', () => {
    const drafts = [...planting(10, '1'), ...planting(10, '2')];
    linkGardenDrafts(drafts, { areaM2: null, sites: [] }, now);
    expect(drafts[0]?.payload.name).toBe('Luống Cải ngọt');
    expect(drafts[3]?.payload.name).toBe('Luống Cải ngọt 2');
  });
});

describe('pastDateFromText', () => {
  it.each([
    ['trồng cải ngọt 3 ngày trước', '2026-12-19'],
    ['trồng được hai tuần rồi', '2026-12-08'],
    ['tuần trước trồng ớt', '2026-12-15'],
    ['thả gà vào chuồng từ tuần trước', '2026-12-15'],
    ['trồng ngày 15 tháng 11', '2026-11-15'],
    ['trồng từ ngày 1/12', '2026-12-01'],
    ['hôm qua trồng ớt', '2026-12-21'],
    ['trồng 1 luống ớt', null],
    ['nuôi 50 con gà được 20 ngày tuổi', null],
  ])('%s', (text, expected) => {
    expect(pastDateFromText(text, now)).toBe(expected);
  });
});

describe('địa chỉ vườn lấy theo nhà', () => {
  const home = { provinceCode: '01', communeCode: '00004' };
  const garden = (payload = {}) =>
    farm({ provinceCode: undefined, communeCode: undefined, ...payload });

  it('chưa nói ở đâu thì lấy địa chỉ hộ, đã nói thì giữ nguyên', () => {
    const drafts = [garden()];
    borrowHomeLocation(drafts, home, null);
    expect(drafts[0]?.payload).toMatchObject(home);
    const told = [garden({ provinceCode: '79', communeCode: '1' })];
    borrowHomeLocation(told, home, null);
    expect(told[0]?.payload).toMatchObject({
      provinceCode: '79',
      communeCode: '1',
    });
  });

  it('nói nơi chưa nhận ra thì phải hỏi, để sau mới lấy địa chỉ hộ', () => {
    const drafts = [garden()];
    borrowHomeLocation(drafts, home, 'vườn ở Uy Nỗ');
    expect(drafts[0]?.payload.communeCode).toBeUndefined();
    // Another answer in between must not settle it silently.
    borrowHomeLocation(drafts, home, null);
    expect(drafts[0]?.payload.communeCode).toBeUndefined();
    markSlotDeferred(drafts, 'location', 'Để sau');
    borrowHomeLocation(drafts, home, null);
    expect(drafts[0]?.payload).toMatchObject(home);
  });

  it('không đụng vào vườn đã có', () => {
    const drafts = [garden({ intent: 'update_farm_profile' })];
    borrowHomeLocation(drafts, home, null);
    expect(drafts[0]?.payload.communeCode).toBeUndefined();
  });

  it.each([
    ['vườn ở Uy Nỗ', true],
    ['xã Đông Anh', true],
    ['vườn ở sau nhà', false],
    ['tôi muốn tạo hồ sơ vườn', false],
  ])('%s → %s', (text, expected) => {
    expect(namesPlace(text)).toBe(expected);
  });
});
