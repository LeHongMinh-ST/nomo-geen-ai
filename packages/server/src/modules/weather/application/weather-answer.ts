import { displayDate } from '../../../shared/text/display-date.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import {
  addDaysToDateString,
  isValidDateString,
  toVietnamDateString,
} from '../../../shared/time/vietnam-time.js';

export interface WeatherAnswer {
  kind: 'ANSWER' | 'NO_DATA';
  text: string;
}

interface WeatherDay {
  date: string;
  low: number | null;
  high: number | null;
  rain: number | null;
}

interface WeatherAlert {
  title: string;
  message: string;
  validFrom: string;
  validTo: string;
  status: string;
}

interface WeatherSnapshot {
  current: Record<string, unknown> | null;
  days: WeatherDay[];
  alerts: WeatherAlert[];
}

const UNSUPPORTED_WEATHER_DATE =
  /\b(?:\d+|hom qua|hom kia|ngay kia|ngay mot|tuan (?:nay|sau|toi|truoc)|cuoi tuan|dau tuan|thang (?:nay|sau|toi|truoc|\d+)|quy (?:nay|sau|toi|truoc)|nam (?:nay|sau|toi|truoc|\d{4})|thu (?:hai|ba|tu|nam|sau|bay)|chu nhat|(?:vai|may) ngay (?:toi|nua|sau))\b/;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function numberAt(record: Record<string, unknown> | null, key: string) {
  const value = record?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function temperature(value: number): string {
  return `${Math.round(value)}°C`;
}

function amount(value: number | null): string {
  if (value === null) return 'không rõ';
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} mm`;
}

function range(values: Array<number | null>): string | null {
  const low = values[0];
  const high = values[1];
  if (low !== null && high !== null) {
    return `từ ${temperature(low)} đến ${temperature(high)}`;
  }
  if (high !== null) return `cao nhất ${temperature(high)}`;
  if (low !== null) return `thấp nhất ${temperature(low)}`;
  return null;
}

function utcDayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

function weekdayName(date: string): string {
  return (
    [
      'Chủ nhật',
      'Thứ Hai',
      'Thứ Ba',
      'Thứ Tư',
      'Thứ Năm',
      'Thứ Sáu',
      'Thứ Bảy',
    ][utcDayOfWeek(date)] ?? 'Ngày'
  );
}

function dayMonth(date: string): string {
  return displayDate(date).slice(0, 5);
}

function weekdayDay(date: string): string {
  const name = weekdayName(date);
  return `${name.replace(/^Thứ/, 'thứ')} ${dayMonth(date)}`;
}

function noData(text: string): WeatherAnswer {
  return { kind: 'NO_DATA', text };
}

function vietnamDateOf(value: string): string | null {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : toVietnamDateString(parsed);
}

function cleanAlertLine(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?;:]+$/u, '');
}

function alertsSentence(
  alerts: WeatherAlert[],
  fromDate: string,
  toDate: string,
): string {
  const active = alerts
    .filter((alert) => !alert.status || alert.status === 'ACTIVE')
    .map((alert) => ({
      alert,
      from: vietnamDateOf(alert.validFrom),
      to: vietnamDateOf(alert.validTo),
    }))
    .filter(
      (item): item is { alert: WeatherAlert; from: string; to: string } =>
        item.from !== null &&
        item.to !== null &&
        item.from <= toDate &&
        item.to >= fromDate,
    )
    .slice(0, 2)
    .map(({ alert }) => {
      const title = cleanAlertLine(alert.title);
      const message = cleanAlertLine(alert.message);
      if (title && message) {
        return normalizeText(title) === normalizeText(message)
          ? title
          : `${title}: ${message}`;
      }
      return title || message;
    })
    .filter(Boolean);
  return active.length > 0 ? ` Cảnh báo thời tiết: ${active.join('; ')}.` : '';
}

function readSnapshot(result: unknown): WeatherSnapshot | null {
  const root = asRecord(result);
  if (root?.available !== true) return null;
  const snapshot = asRecord(root.snapshot);
  if (!snapshot) return null;
  const current = asRecord(snapshot.current);
  const days = (Array.isArray(snapshot.daily) ? snapshot.daily : [])
    .map((entry) => {
      const record = asRecord(entry);
      const time = record?.time;
      if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(time)) {
        return null;
      }
      return {
        date: time.slice(0, 10),
        low: numberAt(record, 'temperature_2m_min'),
        high: numberAt(record, 'temperature_2m_max'),
        rain: numberAt(record, 'precipitation_sum'),
      } satisfies WeatherDay;
    })
    .filter((entry): entry is WeatherDay => entry !== null);
  const alerts = (Array.isArray(root.alerts) ? root.alerts : [])
    .map((entry) => {
      const record = asRecord(entry);
      const title =
        typeof record?.title === 'string' ? record.title.trim() : '';
      const message =
        typeof record?.message === 'string' ? record.message.trim() : '';
      const validFrom =
        typeof record?.validFrom === 'string' ? record.validFrom : '';
      const validTo = typeof record?.validTo === 'string' ? record.validTo : '';
      const status = typeof record?.status === 'string' ? record.status : '';
      if ((!title && !message) || !validFrom || !validTo) return null;
      return { title, message, validFrom, validTo, status };
    })
    .filter((entry): entry is WeatherAlert => entry !== null);
  return { current, days, alerts };
}

function daySentence(day: WeatherDay, label: string): string {
  const temp = range([day.low, day.high]);
  const parts = [
    ...(temp ? [`nhiệt độ ${temp}`] : []),
    `mưa ${amount(day.rain)}`,
  ];
  return `${label}: ${parts.join(', ')}`;
}

function daysBetween(fromDate: string, toDate: string): string[] | null {
  const dates: string[] = [];
  let date = fromDate;
  while (date <= toDate) {
    if (dates.length >= 31) return null;
    dates.push(date);
    date = addDaysToDateString(date, 1);
  }
  return dates;
}

function formatSingleDay(
  snapshot: WeatherSnapshot,
  date: string,
  today: string,
  location: string,
): WeatherAnswer {
  const day = snapshot.days.find((entry) => entry.date === date);
  const isToday = date === today;
  if (!day && !(isToday && snapshot.current)) {
    return noData(
      isToday
        ? 'Mình chưa có dữ liệu thời tiết cho hôm nay.'
        : `Mình chưa có dự báo thời tiết cho ngày ${displayDate(date)}.`,
    );
  }

  const parts: string[] = [];
  if (isToday && snapshot.current) {
    const temp = numberAt(snapshot.current, 'temperature_2m');
    const humidity = numberAt(snapshot.current, 'relative_humidity_2m');
    const precipitation = numberAt(snapshot.current, 'precipitation');
    const wind = numberAt(snapshot.current, 'wind_speed_10m');
    const currentParts = [
      ...(temp !== null ? [`nhiệt độ ${temperature(temp)}`] : []),
      ...(humidity !== null ? [`độ ẩm ${Math.round(humidity)}%`] : []),
      ...(wind !== null ? [`gió ${Math.round(wind)} km/h`] : []),
      ...(precipitation !== null ? [`mưa ${amount(precipitation)}`] : []),
    ];
    if (currentParts.length > 0) {
      parts.push(`Hiện tại tại ${location}: ${currentParts.join(', ')}.`);
    }
  }
  if (day) {
    const label = isToday
      ? `Hôm nay (${displayDate(day.date)})`
      : `${weekdayName(day.date)} (${displayDate(day.date)})`;
    parts.push(`${daySentence(day, `${label} tại ${location}`)}.`);
  }
  if (parts.length === 0) {
    return noData('Mình chưa có dữ liệu thời tiết cho thời điểm này.');
  }
  return {
    kind: 'ANSWER',
    text: `${parts.join(' ')}${alertsSentence(snapshot.alerts, date, date)}`,
  };
}

function formatRangeDays(
  snapshot: WeatherSnapshot,
  fromDate: string,
  toDate: string,
  location: string,
): WeatherAnswer {
  const dates = daysBetween(fromDate, toDate);
  if (!dates) {
    return noData('Mình chưa có dự báo thời tiết cho khoảng thời gian đó.');
  }
  const byDate = new Map(snapshot.days.map((day) => [day.date, day]));
  const days = dates
    .map((date) => byDate.get(date))
    .filter((day): day is WeatherDay => Boolean(day));
  if (days.length === 0) {
    return noData('Mình chưa có dự báo thời tiết cho khoảng thời gian đó.');
  }

  const lows = days
    .map((day) => day.low)
    .filter((value): value is number => value !== null);
  const highs = days
    .map((day) => day.high)
    .filter((value): value is number => value !== null);
  const temp = range([
    lows.length > 0 ? Math.min(...lows) : null,
    highs.length > 0 ? Math.max(...highs) : null,
  ]);
  const rainyDays = days
    .filter((day) => day.rain !== null && day.rain > 0)
    .map((day) => weekdayDay(day.date));
  const parts = [
    ...(temp ? [`nhiệt độ ${temp}`] : []),
    rainyDays.length > 0
      ? `mưa vào ${rainyDays.join(', ')}`
      : 'không có mưa đáng kể',
  ];
  const missing = dates.filter((date) => !byDate.has(date));
  let text = `Từ ${dayMonth(fromDate)} đến ${dayMonth(toDate)} tại ${location}: ${parts.join('; ')}.`;
  if (missing.length > 0) {
    text +=
      missing.length <= 3
        ? ` Chưa có dự báo cho ${missing.map(dayMonth).join(', ')}.`
        : ` Chưa có dự báo cho ${missing.length} ngày còn lại.`;
  }
  return {
    kind: 'ANSWER',
    text: `${text}${alertsSentence(snapshot.alerts, fromDate, toDate)}`,
  };
}

/**
 * Reads only stored WeatherService data for explicit dates. Null or omitted
 * dates mean today. A date outside the stored forecast never borrows numbers
 * from another day.
 */
export function formatWeatherAnswer(input: {
  result: unknown;
  fromDate?: string | null;
  toDate?: string | null;
  now?: Date;
  locationLabel?: string;
}): WeatherAnswer | null {
  const snapshot = readSnapshot(input.result);
  if (!snapshot) return null;
  const today = toVietnamDateString(input.now);
  const fromInput = input.fromDate ?? null;
  const toInput = input.toDate ?? null;
  if (
    (fromInput !== null && !isValidDateString(fromInput)) ||
    (toInput !== null && !isValidDateString(toInput))
  ) {
    return noData('Mình chưa có dự báo thời tiết cho mốc thời gian đó.');
  }
  const fromDate = fromInput ?? today;
  const toDate = toInput ?? (fromInput !== null ? fromInput : today);
  const location = input.locationLabel ?? 'khu vực của bạn';
  if (toDate < fromDate) {
    return noData('Mình chưa có dự báo thời tiết cho mốc thời gian đó.');
  }
  if (fromDate < today) {
    return noData('Mình chưa có dữ liệu thời tiết cho ngày đã qua.');
  }
  if (fromDate === toDate) {
    return formatSingleDay(snapshot, fromDate, today, location);
  }
  return formatRangeDays(snapshot, fromDate, toDate, location);
}

/**
 * Planner-bypass weather route: only today and tomorrow are recognised. Any
 * other date phrase returns "no forecast" instead of borrowing today's values.
 */
export function answerWeatherQuestion(input: {
  result: unknown;
  question: string;
  now?: Date;
  locationLabel?: string;
}): WeatherAnswer | null {
  const today = toVietnamDateString(input.now);
  const normalized = normalizeText(input.question);
  if (UNSUPPORTED_WEATHER_DATE.test(normalized)) {
    return noData('Mình chưa có dự báo thời tiết cho mốc thời gian đó.');
  }
  const tomorrow = /\b(?:ngay mai|mai)\b/.test(normalized)
    ? addDaysToDateString(today, 1)
    : today;
  return formatWeatherAnswer({
    result: input.result,
    fromDate: tomorrow,
    toDate: tomorrow,
    now: input.now,
    locationLabel: input.locationLabel,
  });
}
