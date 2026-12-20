import type { WeatherAlertInput, WeatherSnapshotInput } from './weather.js';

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
