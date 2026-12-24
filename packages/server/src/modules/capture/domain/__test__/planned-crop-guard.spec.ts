import type { IntentExtractionResult } from '../../../../platform/ai-gateway/domain/ai.ports.js';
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

  it('reads a misheard animal-raising verb through the species and group word', () => {
    const { items, mode } = read(
      'tôi muốn chống một đàn gà.',
      'declare_farm_profile',
    );
    expect(mode).toBe('LOG');
    expect(items).toEqual([
      expect.objectContaining({
        intent: 'create_crop_planting',
        slots: {
          speciesLabel: 'Gà',
          domain: 'LIVESTOCK',
          planned: true,
        },
        rawQuote: 'tôi muốn chống một đàn gà.',
      }),
    ]);
  });

  it('replaces an empty animal planting placeholder with the named herd', () => {
    const { items } = guardPlannedCrops('tôi muốn chống một đàn gà.', {
      mode: 'LOG',
      confidence: 0.9,
      items: [
        {
          intent: 'create_crop_planting',
          slots: { planned: true },
          confidence: 0.9,
          rawQuote: 'tôi muốn chống một đàn gà.',
        },
      ],
      modelVersion: 'test',
      promptVersion: 'test',
    } as unknown as IntentExtractionResult);
    expect(items).toHaveLength(1);
    expect(items[0]?.slots).toMatchObject({
      speciesLabel: 'Gà',
      domain: 'LIVESTOCK',
      planned: true,
    });
  });

  it('keeps buying an animal as a question', () => {
    const { items } = read('tôi muốn mua một đàn gà.', 'ask_question');
    expect(items.map((item) => item.intent)).toEqual(['ask_question']);
    expect(
      read('tôi muốn biết về đàn gà.', 'ask_question').items[0]?.intent,
    ).toBe('ask_question');
  });

  it('keeps both a crop plan and an animal plan in one sentence', () => {
    const { items } = read('tôi muốn trồng rau cải và nuôi một đàn gà');
    expect(items.map((item) => [item.intent, item.slots.speciesLabel])).toEqual(
      expect.arrayContaining([
        ['create_crop_planting', 'Rau cải'],
        ['create_crop_planting', 'Gà'],
      ]),
    );
  });

  const fromPlantingTool = (text: string) =>
    guardPlannedCrops(text, {
      mode: 'LOG',
      confidence: 1,
      items: [
        {
          intent: 'create_crop_planting',
          slots: { planned: true, speciesLabel: 'cải ngọt' },
          confidence: 1,
          rawQuote: text,
        },
      ],
      modelVersion: 'test',
      promptVersion: 'test',
    }).items[0]?.slots.planned;

  it.each([
    'hôm nay tôi vừa trồng một luống rau cải ngọt hai mươi mét vuông.',
    'Tôi đã gieo cải ngọt',
    'Tôi trồng cải ngọt xong rồi',
    'Hôm qua tôi trồng cải ngọt',
    'toi vua trong mot luong cai ngot',
    'Tôi mới thả ba mươi con gà',
  ])('reads "%s" as already planted', (text) => {
    expect(fromPlantingTool(text)).toBeUndefined();
  });

  it.each([
    'Tôi muốn trồng một luống cải ngọt hai mươi mét vuông',
    'Ngày mai tôi trồng cải ngọt',
    'Tôi định trồng cải ngọt ở luống mới',
    'Trồng cải ngọt ở luống mới',
    'Tôi chưa trồng cải ngọt',
  ])('keeps "%s" as a plan', (text) => {
    expect(fromPlantingTool(text)).toBe(true);
  });
});
