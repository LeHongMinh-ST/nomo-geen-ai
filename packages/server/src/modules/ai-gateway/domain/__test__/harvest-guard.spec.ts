import type { IntentExtractionResult } from '../ai.ports.js';
import { guardHarvestReports } from '../harvest-guard.js';

const read = (text: string, intent: string, rawQuote?: string) =>
  guardHarvestReports(text, {
    mode: 'LOG',
    confidence: 0.8,
    items: [
      {
        intent,
        slots: {},
        confidence: 0.8,
        ...(rawQuote ? { rawQuote } : {}),
      },
    ],
  } as unknown as IntentExtractionResult);
const intents = (result: IntentExtractionResult) =>
  result.items.map((item) => item.intent);

describe('guardHarvestReports', () => {
  it('turns a misread harvest into a harvest', () => {
    for (const wrong of ['log_care_event', 'update_production_unit']) {
      expect(intents(read('hôm nay hái 5 kg cải', wrong))).toEqual([
        'record_harvest',
      ]);
    }
  });

  it('keeps the other work of the sentence', () => {
    const text = 'Sáng nay tưới cải, vừa hái 5 kg cà chua';
    expect(intents(read(text, 'log_care_event', 'Sáng nay tưới cải'))).toEqual([
      'record_harvest',
      'log_care_event',
    ]);
  });

  it('answers a harvest question instead of recording it', () => {
    const result = read('Cải hái được chưa?', 'record_harvest');
    expect(intents(result)).toEqual(['safety_check']);
    expect(result.mode).toBe('SAFETY_CHECK');
  });

  it('leaves care notes alone', () => {
    expect(intents(read('đã tưới cải', 'log_care_event'))).toEqual([
      'log_care_event',
    ]);
  });
});
