import { describe, expect, it } from 'vitest';
import {
  answerWeatherQuestion,
  formatWeatherAnswer,
} from '../weather-answer.js';

const now = new Date('2026-12-24T03:00:00.000Z');

function day(
  date: string,
  low: number,
  high: number,
  rain = 0,
): Record<string, unknown> {
  return {
    time: date,
    temperature_2m_min: low,
    temperature_2m_max: high,
    precipitation_sum: rain,
  };
}

const result = {
  available: true,
  snapshot: {
    current: {
      temperature_2m: 24,
      relative_humidity_2m: 75,
      precipitation: 0.5,
      wind_speed_10m: 5,
    },
    daily: [
      day('2026-12-24', 19, 26, 0),
      day('2026-12-25', 18, 25, 4),
      day('2026-12-26', 17, 24, 0),
      day('2026-12-27', 18, 25, 1.2),
      day('2026-12-28', 19, 26, 0),
      day('2026-12-29', 20, 27, 0),
      day('2026-12-30', 20, 27, 0),
    ],
  },
  alerts: [],
};

describe('formatWeatherAnswer', () => {
  it('answers today with current conditions and today forecast', () => {
    const answer = formatWeatherAnswer({ result, now });
    expect(answer?.kind).toBe('ANSWER');
    expect(answer?.text).toContain('24°C');
    expect(answer?.text).toContain('75%');
    expect(answer?.text).toContain('0.5 mm');
    expect(answer?.text).toContain('Hôm nay (24/12/2026)');
    expect(answer?.text).toContain('19°C đến 26°C');
  });

  it('answers tomorrow from the explicit date', () => {
    const answer = formatWeatherAnswer({
      result,
      fromDate: '2026-12-25',
      toDate: '2026-12-25',
      now,
    });
    expect(answer?.kind).toBe('ANSWER');
    expect(answer?.text).toContain('Thứ Sáu (25/12/2026)');
    expect(answer?.text).toContain('từ 18°C đến 25°C');
    expect(answer?.text).toContain('4 mm');
  });

  it('summarises a multi-day range with one temperature span and rainy days', () => {
    const answer = formatWeatherAnswer({
      result,
      fromDate: '2026-12-24',
      toDate: '2026-12-27',
      now,
    });
    expect(answer?.kind).toBe('ANSWER');
    expect(answer?.text).toContain('Từ 24/12 đến 27/12');
    expect(answer?.text).toContain('nhiệt độ từ 17°C đến 26°C');
    expect(answer?.text).toContain('mưa vào thứ Sáu 25/12, Chủ nhật 27/12');
    expect(answer?.text).not.toContain('mưa 0 mm');
    expect(answer?.text).not.toContain('2026');
  });

  it('says no significant rain when every day in the range is dry', () => {
    const answer = formatWeatherAnswer({
      result,
      fromDate: '2026-12-28',
      toDate: '2026-12-30',
      now,
    });
    expect(answer?.kind).toBe('ANSWER');
    expect(answer?.text).toContain('không có mưa đáng kể');
    expect(answer?.text).not.toContain('mưa vào');
  });

  it('mentions days missing from the stored forecast', () => {
    const answer = formatWeatherAnswer({
      result,
      fromDate: '2026-12-28',
      toDate: '2026-12-31',
      now,
    });
    expect(answer?.kind).toBe('ANSWER');
    expect(answer?.text).toContain('Chưa có dự báo cho 31/12');
  });

  it('resolves a single future date instead of today', () => {
    const answer = formatWeatherAnswer({
      result,
      fromDate: '2026-12-28',
      toDate: '2026-12-28',
      now,
    });
    expect(answer?.kind).toBe('ANSWER');
    expect(answer?.text).toContain('Thứ Hai (28/12/2026)');
    expect(answer?.text).not.toContain('24°C');
  });

  it('rejects an invalid date format', () => {
    const answer = formatWeatherAnswer({
      result,
      fromDate: '2026-02-30',
      now,
    });
    expect(answer?.kind).toBe('NO_DATA');
    expect(answer?.text).toContain('chưa có dự báo');
  });

  it('says there is no data for past dates', () => {
    const answer = formatWeatherAnswer({
      result,
      fromDate: '2026-12-23',
      now,
    });
    expect(answer).toEqual({
      kind: 'NO_DATA',
      text: 'Mình chưa có dữ liệu thời tiết cho ngày đã qua.',
    });
  });

  it('says there is no data for a day outside stored forecast', () => {
    const answer = formatWeatherAnswer({
      result,
      fromDate: '2027-01-01',
      now,
    });
    expect(answer?.kind).toBe('NO_DATA');
    expect(answer?.text).toContain('01/01/2027');
  });

  it('returns null when the weather result is unavailable so the web path can run', () => {
    expect(
      formatWeatherAnswer({
        result: { available: false },
        now,
      }),
    ).toBeNull();
  });

  it('adds at most two active alerts that overlap the requested days', () => {
    const resultWithAlerts = {
      ...result,
      alerts: [
        {
          alertId: 'expired',
          title: 'Hết hạn',
          message: 'Đã hết hiệu lực',
          validFrom: '2026-12-20T00:00:00+07:00',
          validTo: '2026-12-23T00:00:00+07:00',
          status: 'ACTIVE',
        },
        {
          alertId: 'inactive',
          title: 'Tắt',
          message: 'Không hoạt động',
          validFrom: '2026-12-24T00:00:00+07:00',
          validTo: '2026-12-28T00:00:00+07:00',
          status: 'INACTIVE',
        },
        {
          alertId: 'storm',
          title: 'Bão',
          message: 'Gió mạnh cấp 8.',
          validFrom: '2026-12-23T00:00:00+07:00',
          validTo: '2026-12-26T00:00:00+07:00',
          status: 'ACTIVE',
        },
        {
          alertId: 'rain',
          title: 'Mưa lớn',
          message: 'Mưa 100 mm trong 24 giờ',
          validFrom: '2026-12-24T00:00:00+07:00',
          validTo: '2026-12-25T00:00:00+07:00',
          status: 'ACTIVE',
        },
        {
          alertId: 'cold',
          title: 'Rét',
          message: 'Rét hại',
          validFrom: '2026-12-26T00:00:00+07:00',
          validTo: '2026-12-30T00:00:00+07:00',
          status: 'ACTIVE',
        },
      ],
    };

    const today = formatWeatherAnswer({
      result: resultWithAlerts,
      now,
    });
    expect(today?.kind).toBe('ANSWER');
    expect(today?.text).toContain(
      'Cảnh báo thời tiết: Bão: Gió mạnh cấp 8; Mưa lớn: Mưa 100 mm trong 24 giờ.',
    );
    expect(today?.text).not.toContain('Rét');
    expect(today?.text).not.toContain('Hết hạn');
    expect(today?.text).not.toContain('Tắt');

    const range = formatWeatherAnswer({
      result: {
        ...result,
        alerts: [
          {
            alertId: 'cold',
            title: 'Rét',
            message: 'Rét hại',
            validFrom: '2026-12-26T00:00:00+07:00',
            validTo: '2026-12-30T00:00:00+07:00',
            status: 'ACTIVE',
          },
        ],
      },
      fromDate: '2026-12-24',
      toDate: '2026-12-27',
      now,
    });
    expect(range?.kind).toBe('ANSWER');
    expect(range?.text).toContain('Cảnh báo thời tiết: Rét: Rét hại.');
  });
});

describe('answerWeatherQuestion', () => {
  it('accepts today and tomorrow on the planner-bypass route', () => {
    const today = answerWeatherQuestion({
      result,
      question: 'Thời tiết hôm nay thế nào?',
      now,
    });
    expect(today?.kind).toBe('ANSWER');
    expect(today?.text).toContain('Hôm nay (24/12/2026)');

    const tomorrow = answerWeatherQuestion({
      result,
      question: 'Dự báo thời tiết ngày mai ra sao?',
      now,
    });
    expect(tomorrow?.kind).toBe('ANSWER');
    expect(tomorrow?.text).toContain('Thứ Sáu (25/12/2026)');
  });

  it('returns no forecast for any other date phrase without using today numbers', () => {
    for (const question of [
      'Tháng sau thời tiết thế nào?',
      '3 ngày tới có mưa không?',
      'Ngày 28 có mưa không?',
      'Thời tiết ngày kia thế nào?',
      'Thời tiết cuối tuần này thế nào?',
      'Thời tiết thứ Hai tuần này thế nào?',
    ]) {
      const answer = answerWeatherQuestion({ result, question, now });
      expect(answer?.kind, question).toBe('NO_DATA');
      expect(answer?.text, question).toContain('chưa có dự báo');
      expect(answer?.text, question).not.toContain('24°C');
      expect(answer?.text, question).not.toContain('75%');
    }
  });
});
