import { describe, expect, it } from 'vitest';
import type { IntentExtractionResult } from '../ai.ports.js';
import { guardNotDone } from '../not-done-guard.js';

function extraction(
  intent: string,
  slots: Record<string, unknown> = {},
  rawQuote?: string,
): IntentExtractionResult {
  return {
    mode: 'LOG',
    confidence: 1,
    items: [
      {
        intent,
        slots,
        confidence: 1,
        ...(rawQuote ? { rawQuote } : {}),
      },
    ],
    modelVersion: 'test',
    promptVersion: 'test.v1',
  };
}

describe('guardNotDone', () => {
  it('bỏ việc bị phủ định hoặc dự định', () => {
    for (const text of [
      'hôm nay tôi không tưới luống rau muống',
      'chiều nay tôi sẽ bón phân cho rau muống',
      'mai tôi định phun thuốc',
    ]) {
      const result = guardNotDone(text, extraction('log_care_event'));
      expect(result.items.map((item) => item.intent)).toEqual(['uncertain']);
      expect(result.mode).toBe('UNCERTAIN');
    }
  });

  it('giữ việc đã làm và bỏ việc dự định trong cùng câu', () => {
    const text = 'tưới rồi, mai bón';
    const withWatering = guardNotDone(
      text,
      extraction('log_care_event', { eventType: 'watering' }, 'tưới rồi'),
    );
    expect(withWatering.items).toHaveLength(1);
    const withFertilizing = guardNotDone(
      text,
      extraction('log_care_event', { eventType: 'fertilizing' }, 'mai bón'),
    );
    expect(withFertilizing.items.map((item) => item.intent)).toEqual([
      'uncertain',
    ]);
  });

  it('xét đàn, ao như luống rau', () => {
    const harvest = (text: string) =>
      guardNotDone(text, extraction('record_harvest')).items[0]?.intent;
    expect(harvest('tôi chưa xuất chuồng đàn gà')).toBe('uncertain');
    expect(harvest('hôm nay không nhặt trứng')).toBe('uncertain');
    expect(harvest('tôi chưa hái rau')).toBe('uncertain');
    expect(harvest('xuất chuồng 20 con, còn lại chưa xuất chuồng')).toBe(
      'record_harvest',
    );
  });

  it('hỏi thêm sau câu "chưa làm" không thành đã làm', () => {
    const result = guardNotDone(
      'tôi chưa tưới, nên tưới lúc nào?',
      extraction('log_care_event', { eventType: 'watering' }),
    );
    expect(result.items[0]?.intent).toBe('uncertain');
  });

  it('không bỏ trồng mới, dời lịch và ngày dự kiến', () => {
    const text = 'tuần sau tôi trồng cà chua';
    for (const intent of ['create_crop_planting', 'reschedule_care_task']) {
      const result = guardNotDone(text, extraction(intent));
      expect(result.items).toHaveLength(1);
    }
  });
});
