import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import {
  askForMissingSlot,
  plannedStartQuestion,
} from '../drafting/capture-prompts.js';
import {
  correctedPart,
  describeDrafts,
  detectInputEventType,
  farmNameFromReply,
  isCorrection,
  parseAppliedAtFromText,
  parseQuantityFromText,
  pastDateFromText,
} from '../drafting/capture-support.js';

describe('Capture support parsing', () => {
  const now = new Date('2026-12-22T03:00:00.000Z');

  it('applies Vietnamese afternoon/evening periods to explicit hours', () => {
    const afternoon = parseAppliedAtFromText('hôm qua phun lúc 5h chiều', now);
    expect(afternoon).toMatchObject({
      value: '2026-12-21T17:00',
      timePrecision: 'EXACT',
    });
    expect(afternoon?.at.toISOString()).toBe('2026-12-21T10:00:00.000Z');

    const morning = parseAppliedAtFromText('hôm qua phun lúc 5h sáng', now);
    expect(morning?.value).toBe('2026-12-21T05:00');
    const plain = parseAppliedAtFromText('hôm qua tôi phun lúc 5h', now);
    expect(plain?.value).toBe('2026-12-21T05:00');
    const evening = parseAppliedAtFromText('hôm qua phun lúc 7h tối', now);
    expect(evening?.value).toBe('2026-12-21T19:00');
  });

  it('treats 1/2 as a fraction rather than a date', () => {
    expect(
      parseAppliedAtFromText('vừa phun 1/2 bình thuốc', now),
    ).toMatchObject({
      value: '2026-12-22',
      timePrecision: 'DAY',
    });
    expect(parseQuantityFromText('vừa phun 1/2 bình thuốc')).toBe('0.5 binh');
    expect(parseAppliedAtFromText('phun ngày 1/2', now)?.value).toBe(
      '2026-02-01',
    );
  });

  it('reads dotted thousands and unit quantities', () => {
    expect(parseQuantityFromText('phun 1.000 ml')).toBe('1000 ml');
    expect(parseQuantityFromText('năm cân')).toBe('5 kg');
    expect(parseQuantityFromText('năm cần câu')).toBeUndefined();
  });

  it('does not confuse bốn with bón or 4 with fertilizer', () => {
    expect(detectInputEventType('phun thuốc trừ sâu cho bốn luống')).toBe(
      'pesticide_application',
    );
    expect(detectInputEventType('bón phân cho bốn luống')).toBe('fertilizing');
    expect(detectInputEventType('bón cho cải')).toBe('fertilizing');
  });

  it('shows the occurrence date in the care event confirmation', () => {
    const text = describeDrafts([
      {
        operation: 'CREATE',
        entityType: 'EVENT_LOG',
        payload: {
          intent: 'log_care_event',
          eventType: 'watering',
          occurredAt: '2026-12-21T16:59:00.000Z',
          timePrecision: 'DAY',
        },
        fieldProvenance: [],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      },
    ]);
    expect(text).toContain('21/12/2026');
  });
});

describe('tên vườn', () => {
  it.each([
    ['tôi chưa nghĩ ra tên.', 'Vườn nhà'],
    ['tôi chưa nghĩ ra tên bạn có thể tự đặt cho tôi được không.', 'Vườn nhà'],
    ['Chưa nghĩ ra, bạn đặt giúp tôi', 'Vườn nhà'],
    ['tên gì cũng được', 'Vườn nhà'],
    ['tùy bạn', 'Vườn nhà'],
    ['Tuyết Mai', 'Tuyết Mai'],
    ['Vườn Từ Đạt', 'Vườn Từ Đạt'],
    ['Vườn bà Tư', 'Vườn bà Tư'],
    ['chưa trồng gì', null],
  ])('%s → %s', (text, expected) => {
    expect(farmNameFromReply(text)).toBe(expected);
  });
});

describe('planned livestock wording', () => {
  const herd: CaptureDraftInput = {
    operation: 'CREATE',
    entityType: 'PRODUCTION_UNIT',
    payload: {
      intent: 'create_crop_planting',
      speciesLabel: 'Gà',
      domain: 'LIVESTOCK',
      planned: true,
    },
    fieldProvenance: [],
    missingRequired: ['plannedStart'],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };

  it('asks when the herd starts and describes it as nuôi', () => {
    expect(plannedStartQuestion([herd])).toBe(
      'Bạn dự kiến bắt đầu nuôi gà khi nào?',
    );
    const herdPrompt = askForMissingSlot(['plannedStart'], [], {
      domain: 'LIVESTOCK',
      speciesLabel: 'Gà',
    });
    expect(herdPrompt.question).toBe('Bạn dự kiến bắt đầu nuôi gà khi nào?');
    expect(herdPrompt.options.map((option) => option.value)).not.toContain(
      'review',
    );
    expect(describeDrafts([herd])).toContain('Dự kiến nuôi Gà');
    expect(describeDrafts([herd])).not.toContain('Dự kiến trồng');
  });

  it('không đọc lặp chữ phân', () => {
    const text = describeDrafts([
      {
        operation: 'CREATE',
        entityType: 'EVENT_LOG',
        payload: {
          intent: 'record_input_application',
          eventType: 'fertilizing',
          productText: 'Phân NPK',
          appliedAt: '2026-12-21',
        },
        fieldProvenance: [],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      },
    ]);
    expect(text).toContain('bón phân NPK');
  });
});

describe('sửa bằng lời', () => {
  it.each([
    ['Không phải, ba mươi mét vuông', 'ba mươi mét vuông'],
    ['Không phải hôm nay mà là hôm qua', 'hôm qua'],
    ['Đổi thành 30 cây', '30 cây'],
    ['Sửa lại hôm qua', 'Sửa lại hôm qua'],
    ['À không, luống rau muống cơ', 'luống rau muống cơ'],
    ['Ý tôi là cải ngọt', 'Ý tôi là cải ngọt'],
    ['à nhầm cải ngọt.', 'cải ngọt.'],
    ['À nhầm, cải ngọt.', 'cải ngọt.'],
    ['nhầm, hôm qua mới đúng.', 'hôm qua mới đúng.'],
    ['tôi nói nhầm, cải ngọt', 'cải ngọt'],
    ['cải ngọt chứ không phải rau muống.', 'cải ngọt'],
    ['cải ngọt, không phải rau muống', 'cải ngọt'],
    ['à nhầm, cải ngọt chứ không phải rau muống', 'cải ngọt'],
    ['À không, không phải rau muống', 'không phải rau muống'],
  ])('%s → %s', (text, value) => {
    expect(isCorrection(text)).toBe(true);
    expect(correctedPart(text)).toBe(value);
  });

  it('câu thường thì giữ nguyên', () => {
    const text = 'Hôm nay tưới nước, bón phân';
    expect(isCorrection(text)).toBe(false);
    expect(correctedPart(text)).toBe(text);
    expect(isCorrection('À không có gì')).toBe(false);
  });

  it('hiểu ngày trồng đọc bằng chữ', () => {
    const now = new Date('2026-12-23T03:00:00.000Z');
    expect(pastDateFromText('ngày mười lăm tháng mười hai', now)).toBe(
      '2026-12-15',
    );
    expect(pastDateFromText('mùng một tháng mười hai', now)).toBe('2026-12-01');
  });
});

describe('ngày của việc đã làm', () => {
  it.each([
    ['2026-12-25', 'phun ngày 30/12', null],
    ['2026-12-25', 'phun ngày 26/12', null],
    ['2026-12-25', 'phun ngày 5/1', null],
    ['2026-12-25', 'phun ngày 30/12/2026', null],
    ['2026-12-25', 'phun ngày 2027-01-02', null],
    ['2026-12-25', 'phun ngày 25/12', '2026-12-25'],
    ['2026-12-25', 'phun ngày 1/2', '2026-02-01'],
    ['2027-01-05', 'phun ngày 30/12', '2026-12-30'],
  ])('hôm nay %s, "%s" → %s', (today, text, value) => {
    const applied = parseAppliedAtFromText(
      text,
      new Date(`${today}T03:00:00.000Z`),
    );
    expect(applied?.value ?? null).toBe(value);
  });

  it.each([
    ['thứ hai tuần trước', null],
    ['chủ nhật tuần trước', null],
    ['mùng 3 tháng trước', null],
    ['ngày 3 tháng trước', null],
    ['hai tuần trước', '2026-12-11'],
    ['3 tháng trước', '2026-09-26'],
    ['tuần trước', '2026-12-18'],
    ['từ tuần trước', '2026-12-18'],
  ])('"%s" → %s', (text, value) => {
    expect(pastDateFromText(text, new Date('2026-12-25T03:00:00.000Z'))).toBe(
      value,
    );
  });
});

describe('câu xác nhận dùng vật tư', () => {
  const say = (payload: Record<string, unknown>) =>
    describeDrafts([
      {
        operation: 'CREATE',
        entityType: 'EVENT_LOG',
        payload: {
          intent: 'record_input_application',
          eventType: 'pesticide_application',
          productText: 'AbaGreen 3.6EC',
          appliedAt: '2026-12-24',
          unitLabel: 'Cải ngọt - Luống A',
          outputType: 'PRODUCE',
          ...payload,
        },
        fieldProvenance: [],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      },
    ]);

  it('đọc số lượng nên 5 kg khác 50 kg', () => {
    expect(say({ quantity: '5 kg' })).toContain('(5 kg)');
    expect(say({ quantity: '50 kg' })).toContain('(50 kg)');
    expect(say({ quantity: '2 muong' })).toContain('(2 muỗng)');
    expect(say({})).not.toContain('(');
  });

  it('gọi đúng việc tiêm và nói loại nông sản của vật nuôi', () => {
    const text = say({
      eventType: 'vaccination',
      productText: 'vắc xin cúm',
      unitLabel: 'Gà - Chuồng 1',
      outputType: 'EGG',
    });
    expect(text).toContain('Ghi nhận tiêm vắc xin cúm');
    expect(text).not.toContain('phun');
    expect(text).toContain('lấy trứng');
    expect(say({ outputType: 'AQUA' })).toContain('lấy thủy sản');
    expect(say({})).not.toContain('lấy ');
  });
});

describe('số và ngày nói bằng lời', () => {
  it.each([
    ['pha 2 gói rưới gốc', '2 goi'],
    ['bón 2 bao rưới đều', '2 bao'],
    ['phun 10 ml ruồi vàng', '10 ml'],
    ['bốn ký rưỡi', '4.5 kg'],
    ['bon ky ruoi', undefined],
    ['4 kg ruoi', '4.5 kg'],
    ['một phẩy năm cân', '1.5 kg'],
    ['mười hai phẩy năm cân', '12.5 kg'],
  ])('%s → %s', (text, expected) => {
    expect(parseQuantityFromText(text)).toBe(expected);
  });

  it('nửa tháng không phải một tháng, hôm kìa là ba ngày trước', () => {
    const now = new Date('2026-12-25T03:00:00.000Z');
    expect(pastDateFromText('nửa tháng trước', now)).toBeNull();
    expect(pastDateFromText('hôm kìa', now)).toBe('2026-12-22');
    expect(pastDateFromText('hôm kia', now)).toBe('2026-12-23');
  });
});
