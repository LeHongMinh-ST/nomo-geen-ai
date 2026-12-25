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
