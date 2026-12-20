import type { ConfigService } from '@nestjs/config';
import type { WeatherProviderPort } from '../domain/weather-provider.port.js';
import { LocalWeatherProvider } from './local-weather.provider.js';
import { OpenMeteoWeatherProvider } from './open-meteo.provider.js';

export function createWeatherProvider(
  config: ConfigService,
): WeatherProviderPort {
  return config.get<string>('WEATHER_PROVIDER') === 'local'
    ? new LocalWeatherProvider(config)
    : new OpenMeteoWeatherProvider(config);
}
