import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { serviceUnavailable } from '../../../shared/errors/domain-error.js';
import type {
  WeatherAlertInput,
  WeatherSnapshotInput,
} from '../domain/weather.js';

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
    const body = (await response.json()) as Record<string, unknown>;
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
        current: isRecord(body.current) ? body.current : {},
        hourly: Array.isArray(body.hourly) ? body.hourly : [],
        daily: Array.isArray(body.daily) ? body.daily : [],
        source: 'open-meteo',
        fetchedAt: now,
      },
      alerts: [],
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
