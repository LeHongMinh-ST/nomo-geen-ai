import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  WeatherProviderForecast,
  WeatherProviderPort,
  WeatherProviderRequest,
} from '../domain/weather-provider.port.js';

/**
 * Deterministic dev-only weather provider (`WEATHER_PROVIDER=local`).
 * Never used as a fallback when `WEATHER_PROVIDER=open-meteo` fails.
 */
@Injectable()
export class LocalWeatherProvider implements WeatherProviderPort {
  constructor(private readonly config: ConfigService) {}

  async fetchForecast(
    input: WeatherProviderRequest,
  ): Promise<WeatherProviderForecast> {
    const now = new Date();
    const refreshMinutes =
      this.config.get<number>('WEATHER_REFRESH_MINUTES') ?? 60;
    const seed = [...`${input.provinceCode}:${input.communeCode}`].reduce(
      (sum, char) => sum + char.charCodeAt(0),
      0,
    );
    return {
      snapshot: {
        provinceCode: input.provinceCode,
        communeCode: input.communeCode,
        observedAt: now,
        validFrom: now,
        validUntil: new Date(now.getTime() + refreshMinutes * 60_000),
        current: {
          temperature_2m: 24 + (seed % 5),
          relative_humidity_2m: 70 + (seed % 15),
          precipitation: (seed % 4) * 0.5,
          wind_speed_10m: 4 + (seed % 6),
        },
        hourly: [],
        daily: [],
        source: 'local-dev',
        fetchedAt: now,
      },
      alerts: [],
    };
  }
}
