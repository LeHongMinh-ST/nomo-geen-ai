import { describe, expect, it } from 'vitest';
import type { IntentExtractionResult } from '../../../platform/ai-gateway/domain/ai.ports.js';
import { guardEditCommands } from '../../../platform/ai-gateway/domain/edit-command-guard.js';
import {
  detectEditIntent,
  parseRescheduleRequest,
  parseUnitUpdateRequest,
  parseVietnameseDate,
} from '../edit-command.js';
import { extractProfileSlots } from '../slot-extraction.js';

// Tuesday.
const TODAY = '2026-12-22';

function extraction(
  items: Array<[string, string]>,
  mode: IntentExtractionResult['mode'] = 'LOG',
): IntentExtractionResult {
  return {
    items: items.map(([intent, rawQuote]) => ({
      intent,
      rawQuote,
      slots: {},
      confidence: 0.97,
    })),
    mode,
    confidence: 0.97,
    modelVersion: 'm',
    promptVersion: 'p',
  };
}

describe('dời lịch', () => {
  it.each([
    ['Dời lịch tưới cải ngọt sang ngày mai', { dueDate: '2026-12-23' }],
    ['doi lich tuoi sang ngay mai', { dueDate: '2026-12-23' }],
    ['dời lịch tưới sang mai được không?', { dueDate: '2026-12-23' }],
    ['Hoãn tưới 2 ngày', { shiftDays: 2 }],
    ['Dời lịch tưới sớm hơn 1 ngày', { shiftDays: -1 }],
    ['Dời lịch tưới sang 3 ngày nữa', { dueDate: '2026-12-25' }],
    [
      'Dời lịch tưới hôm nay sang thứ 6',
      { dueDate: '2026-12-25', fromDate: '2026-12-22' },
    ],
    [
      'Dời lịch tưới sang ngày mai thay vì hôm nay',
      { dueDate: '2026-12-23', fromDate: '2026-12-22' },
    ],
    [
      'Chuyển ngày bón phân sang 25/12 lúc 5 giờ chiều',
      { dueDate: '2026-12-25', dueTime: '17:00' },
    ],
    ['Dời lịch phun sang chủ nhật tuần sau', { dueDate: '2027-01-03' }],
    ['Dời lịch tưới sang ngày 5', { dueDate: '2027-01-05' }],
    ['Dời lịch tưới sang mai, hôm nay đã bón phân', { dueDate: '2026-12-23' }],
  ])('%s', (text, expected) => {
    expect(detectEditIntent(text)).toBe('reschedule_care_task');
    expect(parseRescheduleRequest(text, TODAY)).toEqual(expected);
  });

  it.each([
    'Hôm nay tôi tưới nước cho cải ngọt',
    'Có nên dời lịch phun thuốc không?',
    'Đừng dời lịch tưới',
    'Đã dời lịch tưới rồi',
    'Đổi tên vườn thành Vườn Hoa Sen',
  ])('không phải lệnh dời: %s', (text) => {
    expect(detectEditIntent(text)).toBeNull();
  });
});

describe('sửa đơn vị sản xuất', () => {
  it.each([
    ['Sửa số lượng cây cải ngọt thành 45 cây', { count: 45 }],
    ['Sửa số cây từ 20 cây thành một trăm cây', { count: 100 }],
    ['Sửa số lượng gà thành 30 con', { count: 30 }],
    ['Sửa diện tích luống cải ngọt thành 15 m2', { areaM2: 15 }],
    ['Cập nhật diện tích cà chua là 1.000 m2', { areaM2: 1000 }],
    ['Cải ngọt đã thu hoạch xong', { status: 'HARVESTED' }],
  ])('%s', (text, expected) => {
    expect(detectEditIntent(text)).toBe('update_production_unit');
    expect(parseUnitUpdateRequest(text)).toEqual(expected);
  });

  it.each([
    'Sửa diện tích vườn thành 180 m2',
    'Sửa diện tích thành 15 m2',
    'Cải ngọt thu hoạch xong chưa',
    'Sau khi thu hoạch xong thì làm gì',
    'Tôi có 20 cây cải ngọt',
  ])('không phải sửa luống: %s', (text) => {
    expect(detectEditIntent(text)).toBeNull();
  });
});

describe('guardEditCommands', () => {
  it('drops a watering log the model invents from a reschedule command', () => {
    const text = 'Dời lịch tưới cải ngọt sang ngày mai';
    const guarded = guardEditCommands(
      text,
      extraction([['log_care_event', 'tưới cải ngọt']]),
    );
    expect(guarded.items.map((item) => item.intent)).toEqual([
      'reschedule_care_task',
    ]);
    expect(guarded.mode).toBe('LOG');
  });

  it('keeps an action reported next to the command', () => {
    const guarded = guardEditCommands(
      'Dời lịch tưới sang mai, hôm nay đã bón phân',
      extraction([
        ['log_care_event', 'Dời lịch tưới sang mai'],
        ['record_input_application', 'hôm nay đã bón phân'],
      ]),
    );
    expect(guarded.items.map((item) => item.intent)).toEqual([
      'reschedule_care_task',
      'record_input_application',
    ]);
  });

  it.each(['Đừng dời lịch tưới', 'Đã dời lịch tưới rồi'])(
    'records no watering for "%s"',
    (text) => {
      const guarded = guardEditCommands(
        text,
        extraction([['log_care_event', text]]),
      );
      expect(guarded.items.map((item) => item.intent)).toEqual(['uncertain']);
      expect(guarded.mode).toBe('UNCERTAIN');
    },
  );

  it('does not touch other sentences', () => {
    const result = extraction([['log_care_event', 'Hôm nay tưới cải']]);
    expect(guardEditCommands('Hôm nay tưới cải', result)).toBe(result);
  });
});

describe('sửa hồ sơ vườn', () => {
  it.each([
    ['Đổi tên vườn thành Vườn Hoa Sen', { displayName: 'Vườn Hoa Sen' }],
    ['Đổi tên vườn từ Vườn A thành Vườn B', { displayName: 'Vườn B' }],
    [
      'Sửa mục đích vườn thành trồng rau bán chợ',
      { purpose: 'trồng rau bán chợ' },
    ],
    ['Sửa diện tích vườn từ 100 m2 thành 180 m2', { areaM2: 180 }],
  ])('%s', (text, expected) => {
    expect(extractProfileSlots(text).slots).toEqual(expected);
  });
});

describe('ngày đọc bằng chữ', () => {
  it.each([
    ['mùng một tháng một', '2027-01-01'],
    ['ngày mùng hai tháng một', '2027-01-02'],
    ['ngày hai mươi lăm tháng mười hai', '2026-12-25'],
    ['ngày 25 tháng 12', '2026-12-25'],
  ])('%s', (text, expected) =>
    expect(parseVietnameseDate(`Trồng ${text}`, '2026-12-23')).toBe(expected),
  );
});

describe('cái thứ hai', () => {
  it('là thứ tự, không phải ngày trong tuần', () => {
    expect(parseVietnameseDate('cái thứ hai', '2026-12-25')).toBeNull();
    expect(parseVietnameseDate('thứ hai tuần sau', '2026-12-25')).toBe(
      '2026-12-28',
    );
  });
});
