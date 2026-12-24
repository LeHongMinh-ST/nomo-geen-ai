import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { gardenChecklist, nextGardenField } from '../garden-checklist.js';

function draft(
  entityType: CaptureDraftInput['entityType'],
  payload: Record<string, unknown>,
  provenance: CaptureDraftInput['fieldProvenance'] = [],
): CaptureDraftInput {
  return {
    operation: entityType === 'FARM_PROFILE' ? 'CREATE' : 'CREATE',
    entityType,
    payload,
    fieldProvenance: provenance,
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
}

const FARM = draft('FARM_PROFILE', {
  intent: 'declare_farm_profile',
  areaM2: 100,
  purpose: 'family_food',
});
const CROP_A = draft('PRODUCTION_UNIT', {
  intent: 'create_crop_planting',
  speciesLabel: 'Cải ngọt',
  planned: true,
});
const CROP_B = draft('PRODUCTION_UNIT', {
  intent: 'create_crop_planting',
  speciesLabel: 'Rau muống',
  planned: true,
});

describe('gardenChecklist', () => {
  it('trả đủ 7 mục đúng trạng thái cho câu khai báo vườn', () => {
    const items = gardenChecklist([FARM, CROP_A, CROP_B], {
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(items).toHaveLength(7);
    expect(items?.map((item) => [item.field, item.state])).toEqual([
      ['location', 'COMPLETED'],
      ['plannedStart', 'MISSING'],
      ['areaM2', 'COMPLETED'],
      ['crops', 'COMPLETED'],
      ['soilType', 'MISSING'],
      ['baselineInputNote', 'MISSING'],
      ['purpose', 'COMPLETED'],
    ]);
    expect(nextGardenField(items ?? [])).toBe('plannedStart');
  });

  it('mục đã hoãn khác MISSING và không bị hỏi lại', () => {
    const deferredSoil = draft(
      'FARM_PROFILE',
      { intent: 'declare_farm_profile', areaM2: 100 },
      [
        {
          path: 'soilType',
          value: null,
          source: 'user_skip',
          status: 'deferred',
          rawValue: 'chưa biết',
        },
      ],
    );
    const items = gardenChecklist([deferredSoil], {
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(items?.find((item) => item.field === 'soilType')?.state).toBe(
      'DEFERRED',
    );
    const foo = gardenChecklist([deferredSoil], {
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(foo?.find((item) => item.field === 'soilType')?.state).toBe(
      'DEFERRED',
    );
  });

  it('không có checklist khi chỉ sửa một thông tin của vườn đã có', () => {
    const update = draft('FARM_PROFILE', {
      intent: 'update_farm_profile',
      areaM2: 200,
    });
    update.operation = 'UPDATE';
    expect(
      gardenChecklist([update], {
        provinceCode: '01',
        communeCode: '00004',
        areaM2: 200,
      }),
    ).toBeNull();
  });

  it('không mở checklist vườn cho đàn vật nuôi dự kiến', () => {
    const herd = draft('PRODUCTION_UNIT', {
      intent: 'create_crop_planting',
      speciesLabel: 'Gà',
      domain: 'LIVESTOCK',
      planned: true,
    });
    expect(gardenChecklist([herd], {})).toBeNull();
  });

  it('không hỏi diện tích cả vườn khi chỉ dự định trồng một luống', () => {
    expect(
      gardenChecklist([CROP_A], { provinceCode: '01', communeCode: '00004' }),
    ).toBeNull();
  });
});
