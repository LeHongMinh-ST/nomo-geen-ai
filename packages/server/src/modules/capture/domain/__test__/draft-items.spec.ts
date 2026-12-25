import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { draftItems } from '../draft-items.js';

const draft = (
  entityType: CaptureDraftInput['entityType'],
  payload: Record<string, unknown>,
): CaptureDraftInput => ({
  operation: 'CREATE',
  entityType,
  payload,
  fieldProvenance: [],
  missingRequired: [],
  missingRecommended: [],
  warnings: [],
  status: 'DRAFT',
});

describe('draftItems', () => {
  it('đếm khu vực, cây trồng và nhật ký trồng là một việc', () => {
    const items = draftItems([
      draft('SITE', { localRef: 'site-1', name: 'Luống cà chua', areaM2: 30 }),
      draft('PRODUCTION_UNIT', {
        intent: 'create_crop_planting',
        localRef: 'unit-1',
        siteRef: 'site-1',
        speciesLabel: 'Cà chua',
        startDate: '2026-12-26',
        planned: true,
      }),
      draft('EVENT_LOG', {
        intent: 'create_crop_planting',
        unitRef: 'unit-1',
        eventType: 'planting',
      }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]?.drafts).toHaveLength(3);
    expect(items[0]?.label).toBe('Trồng dự kiến - Cà chua - Luống cà chua');
  });

  it('tách từng việc không nối với nhau và chỉ nêu tên', () => {
    const items = draftItems([
      draft('EVENT_LOG', {
        intent: 'log_care_event',
        eventType: 'watering',
        unitLabel: 'Rau muống - Luống 2',
        occurredAt: '2026-12-25T01:00:00.000Z',
      }),
      draft('EVENT_LOG', {
        intent: 'record_input_application',
        eventType: 'fertilizing',
        unitLabel: 'Cải ngọt - Luống 1',
        quantity: 5,
        quantityUnit: 'kg',
      }),
      draft('FARM_PROFILE', { intent: 'declare_farm_profile', areaM2: 200 }),
    ]);
    expect(items.map((item) => item.label)).toEqual([
      'Tưới nước - Rau muống - Luống 2',
      'Bón phân - Cải ngọt - Luống 1',
      'Hồ sơ vườn',
    ]);
  });
});
