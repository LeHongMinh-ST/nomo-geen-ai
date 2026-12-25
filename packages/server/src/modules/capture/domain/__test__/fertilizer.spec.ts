import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { recomputeMissingRequired } from '../draft-validator.js';
import { fertilizerFromText } from '../fertilizer.js';

describe('fertilizerFromText', () => {
  it.each([
    ['phân npk', 'Phân NPK'],
    ['Phân chuồng.', 'Phân chuồng'],
    ['bón phân đạm cho rau muống', 'Phân đạm'],
    ['tôi bón lân', 'Phân lân'],
    ['phan chuong', 'Phân chuồng'],
    ['npk', 'Phân NPK'],
  ])('%s → %s', (text, name) => {
    expect(fertilizerFromText(text)).toBe(name);
  });

  it.each([
    'tôi mới bón phân cho cải ngọt hôm qua',
    'mua phân để bón cải',
    'tưới 2 lần với nước',
    'tuoi 2 lan voi nuoc',
    'bón phân đạm trộn thuốc trừ sâu',
    'AbaGreen 3.6EC',
  ])('không nhận: %s', (text) => {
    expect(fertilizerFromText(text)).toBeNull();
  });

  it('chỉ phân bón mới được ghi bằng tên, thuốc vẫn cần danh mục', () => {
    const missing = (eventType: string, productText: string) => {
      const draft: CaptureDraftInput = {
        operation: 'CREATE',
        entityType: 'EVENT_LOG',
        payload: {
          intent: 'record_input_application',
          eventType,
          unitId: 'unit-1',
          appliedAt: '2026-12-24',
          outputType: 'PRODUCE',
          productText,
        },
        fieldProvenance: [],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      };
      recomputeMissingRequired([draft]);
      return draft.missingRequired;
    };
    expect(missing('fertilizing', 'Phân NPK')).toEqual([]);
    expect(missing('fertilizing', 'bón phân cho cải')).toEqual(['product']);
    expect(missing('pesticide_application', 'Phân NPK')).toEqual(['product']);
  });
});
