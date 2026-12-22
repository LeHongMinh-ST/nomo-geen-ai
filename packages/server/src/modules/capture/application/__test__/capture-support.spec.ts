import { describe, expect, it } from 'vitest';
import {
  describeDrafts,
  detectInputEventType,
  parseAppliedAtFromText,
  parseQuantityFromText,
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
