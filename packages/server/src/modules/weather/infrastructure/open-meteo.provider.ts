import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { serviceUnavailable } from '../../../shared/errors/domain-error.js';
import type {
  WeatherAlertInput,
  WeatherSnapshotInput,
} from '../domain/weather.js';
import { LocalWeatherProvider } from './local-weather.provider.js';

export interface WeatherProviderRequest {
  provinceCode: string;
  communeCode: string;
  latitude: number;
  longitude: number;
}

export interface WeatherProviderForecast {
  snapshot: WeatherSnapshotInput;
  alerts: WeatherAlertInput[];
}

export const WEATHER_PROVIDER = Symbol('WEATHER_PROVIDER');

const providerAlertSchema = z.object({
  provinceCodes: z.array(z.string()).optional().default([]),
  communeCodes: z.array(z.string()).optional().default([]),
  type: z.string().optional(),
  severity: z.string().optional(),
  title: z.string(),
  message: z.string(),
  validFrom: z.string(),
  validTo: z.string(),
  source: z.string().optional(),
  externalAlertId: z.string().optional(),
});

const providerAlertsSchema = z.union([
  z.array(providerAlertSchema),
  z
    .object({ alerts: z.array(providerAlertSchema) })
    .transform((value) => value.alerts),
]);

const forecastCurrentSchema = z.looseObject({
  temperature_2m: z.number().finite(),
  relative_humidity_2m: z.number().finite(),
  precipitation: z.number().finite(),
  wind_speed_10m: z.number().finite(),
});

const numberSeriesSchema = z.array(z.number().finite());

const forecastHourlySchema = z
  .looseObject({
    time: z.array(z.string()).min(1),
    temperature_2m: numberSeriesSchema,
    precipitation_probability: numberSeriesSchema,
  })
  .refine(
    (value) =>
      value.temperature_2m.length === value.time.length &&
      value.precipitation_probability.length === value.time.length,
    { message: 'hourly không khớp time' },
  );

const forecastDailySchema = z
  .looseObject({
    time: z.array(z.string()).min(1),
    temperature_2m_max: numberSeriesSchema,
    temperature_2m_min: numberSeriesSchema,
    precipitation_sum: numberSeriesSchema,
  })
  .refine(
    (value) =>
      value.temperature_2m_max.length === value.time.length &&
      value.temperature_2m_min.length === value.time.length &&
      value.precipitation_sum.length === value.time.length,
    { message: 'daily không khớp time' },
  );

const forecastResponseSchema = z.looseObject({
  current: forecastCurrentSchema,
  hourly: forecastHourlySchema,
  daily: forecastDailySchema,
});

export interface WeatherProviderPort {
  fetchForecast(
    input: WeatherProviderRequest,
  ): Promise<WeatherProviderForecast>;
}

@Injectable()
export class OpenMeteoWeatherProvider implements WeatherProviderPort {
  constructor(private readonly config: ConfigService) {}

  async fetchForecast(
    input: WeatherProviderRequest,
  ): Promise<WeatherProviderForecast> {
    const baseUrl =
      this.config.get<string>('WEATHER_BASE_URL') ??
      'https://api.open-meteo.com';
    const params = new URLSearchParams({
      latitude: String(input.latitude),
      longitude: String(input.longitude),
      current:
        'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m',
      hourly: 'temperature_2m,precipitation_probability',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
      timezone: 'Asia/Ho_Chi_Minh',
      forecast_days: '2',
    });
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/v1/forecast?${params.toString()}`, {
        signal: AbortSignal.timeout(
          this.config.get<number>('WEATHER_TIMEOUT_MS') ?? 8000,
        ),
      });
    } catch {
      throw serviceUnavailable(
        'WEATHER_PROVIDER_UNAVAILABLE',
        'Không kết nối được dịch vụ thời tiết.',
      );
    }
    if (!response.ok) {
      throw serviceUnavailable(
        'WEATHER_PROVIDER_UNAVAILABLE',
        `Dịch vụ thời tiết trả lỗi ${response.status}.`,
      );
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw serviceUnavailable(
        'WEATHER_PROVIDER_UNAVAILABLE',
        'Dịch vụ thời tiết trả dữ liệu không hợp lệ.',
      );
    }
    const parsed = forecastResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw serviceUnavailable(
        'WEATHER_PROVIDER_UNAVAILABLE',
        'Dịch vụ thời tiết trả dữ liệu không hợp lệ.',
      );
    }
    const forecast = parsed.data;
    const alerts = await this.fetchProviderAlerts();
    const now = new Date();
    const refreshMinutes =
      this.config.get<number>('WEATHER_REFRESH_MINUTES') ?? 60;
    return {
      snapshot: {
        provinceCode: input.provinceCode,
        communeCode: input.communeCode,
        observedAt: now,
        validFrom: now,
        validUntil: new Date(now.getTime() + refreshMinutes * 60_000),
        current: forecast.current,
        hourly: forecast.hourly.time.map((time, index) => ({
          time,
          temperature_2m: forecast.hourly.temperature_2m[index],
          precipitation_probability:
            forecast.hourly.precipitation_probability[index],
        })),
        daily: forecast.daily.time.map((time, index) => ({
          time,
          temperature_2m_max: forecast.daily.temperature_2m_max[index],
          temperature_2m_min: forecast.daily.temperature_2m_min[index],
          precipitation_sum: forecast.daily.precipitation_sum[index],
        })),
        source: 'open-meteo',
        fetchedAt: now,
      },
      alerts,
    };
  }

  private async fetchProviderAlerts(): Promise<WeatherAlertInput[]> {
    const alertsUrl = this.config.get<string>('WEATHER_ALERTS_URL')?.trim();
    if (!alertsUrl) return [];
    let response: Response;
    try {
      response = await fetch(alertsUrl, {
        signal: AbortSignal.timeout(
          this.config.get<number>('WEATHER_TIMEOUT_MS') ?? 8000,
        ),
      });
    } catch {
      throw serviceUnavailable(
        'WEATHER_PROVIDER_UNAVAILABLE',
        'Không kết nối được nguồn cảnh báo thời tiết.',
      );
    }
    if (!response.ok) {
      throw serviceUnavailable(
        'WEATHER_PROVIDER_UNAVAILABLE',
        `Nguồn cảnh báo thời tiết trả lỗi ${response.status}.`,
      );
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw serviceUnavailable(
        'WEATHER_PROVIDER_UNAVAILABLE',
        'Nguồn cảnh báo thời tiết trả dữ liệu không hợp lệ.',
      );
    }
    const parsed = providerAlertsSchema.safeParse(body);
    if (!parsed.success) {
      throw serviceUnavailable(
        'WEATHER_PROVIDER_UNAVAILABLE',
        'Nguồn cảnh báo thời tiết trả dữ liệu không hợp lệ.',
      );
    }
    return parsed.data.map((raw) => ({
      provinceCodes: raw.provinceCodes,
      communeCodes: raw.communeCodes,
      type: raw.type,
      severity: raw.severity,
      title: raw.title,
      message: raw.message,
      validFrom: new Date(raw.validFrom),
      validTo: new Date(raw.validTo),
      source: raw.source ?? 'open-meteo-alerts',
      externalAlertId: raw.externalAlertId,
    }));
  }
}

export function createWeatherProvider(
  config: ConfigService,
): WeatherProviderPort {
  return config.get<string>('WEATHER_PROVIDER') === 'local'
    ? new LocalWeatherProvider(config)
    : new OpenMeteoWeatherProvider(config);
}
