import type { CareForecastDay } from '../domain/care-planning.js';

/**
 * Weather snapshot JSON is an input-adapter concern. Keep its parsing in the
 * application layer; the care-planning domain only consumes typed forecast days.
 */
export function parseDailyForecast(raw: unknown): CareForecastDay[] {
  if (!Array.isArray(raw)) return [];
  const days: CareForecastDay[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      continue;
    }
    const obj = item as Record<string, unknown>;
    const dateRaw =
      typeof obj.time === 'string'
        ? obj.time
        : typeof obj.date === 'string'
          ? obj.date
          : '';
    const date = dateRaw.slice(0, 10);
    const precipitation = obj.precipitation_sum ?? obj.precipitationMm;
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      typeof precipitation === 'number' &&
      Number.isFinite(precipitation)
    ) {
      days.push({ date, precipitationMm: precipitation });
    }
  }
  return days;
}
