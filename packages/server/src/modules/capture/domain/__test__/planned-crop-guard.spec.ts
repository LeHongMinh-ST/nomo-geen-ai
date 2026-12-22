import type { IntentExtractionResult } from '../../../ai-gateway/domain/ai.ports.js';
import { guardPlannedCrops } from '../planned-crop-guard.js';

const read = (text: string, intent = 'uncertain') =>
  guardPlannedCrops(text, {
    mode: 'UNKNOWN',
    confidence: 0.4,
    items: [{ intent, slots: {}, confidence: 0.4 }],
  } as unknown as IntentExtractionResult);

describe('guardPlannedCrops', () => {
  it('declares the garden and every crop of the sentence', () => {
    const { items } = read(
      'Tôi có một mảnh vườn khoảng 100m², muốn trồng rau cải và rau muống để gia đình ăn.',
      'update_household_profile',
    );
    expect(
      items.map((item) => [item.intent, item.slots.speciesLabel ?? null]),
    ).toEqual([
      ['declare_farm_profile', null],
      ['create_crop_planting', 'Rau cải'],
      ['create_crop_planting', 'Rau muống'],
    ]);
    // 100 m² belongs to the garden, not to each crop.
    expect(items[1]?.rawQuote).not.toContain('100');
  });

  it.each([
    'Hôm nay tôi trồng rau cải',
    'Tôi muốn bắt đầu trồng rau cải, nên làm thế nào?',
    'Hôm nay tưới rau cải',
  ])('leaves "%s" to the model', (text) => {
    expect(read(text).items[0]?.intent).toBe('uncertain');
  });
});
