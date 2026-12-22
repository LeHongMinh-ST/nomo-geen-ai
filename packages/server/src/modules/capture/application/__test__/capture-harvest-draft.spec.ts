import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { applyHarvestReply } from '../drafting/capture-harvest-draft.js';

const harvest = (missing: string): CaptureDraftInput => ({
  operation: 'CREATE',
  entityType: 'EVENT_LOG',
  payload: { intent: 'record_harvest' },
  fieldProvenance: [],
  missingRequired: [missing],
  missingRecommended: [],
  warnings: [],
  status: 'DRAFT',
});

describe('applyHarvestReply', () => {
  it('keeps the quality said next to "chưa cân được"', () => {
    const asked = 'Chưa cân được, chất lượng khá';
    const quality = harvest('harvestQuality');
    applyHarvestReply([quality], asked, 'user_text', []);
    expect(quality.payload.quality).toBe('fair');
    expect(quality.payload.qualityUnknown).toBeUndefined();
    const amount = harvest('harvestQuantity');
    applyHarvestReply([amount], asked, 'user_text', []);
    expect(amount.payload).toMatchObject({
      quality: 'fair',
      quantityUnknown: true,
    });
  });
});
