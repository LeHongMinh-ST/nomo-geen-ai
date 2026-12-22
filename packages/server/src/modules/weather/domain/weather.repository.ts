import type { Prisma, WeatherAlert, WeatherSnapshot } from '@prisma/client';
import type {
  NormalizedAlert,
  WeatherSnapshotInput,
} from '../../weather/domain/weather.js';

export const WEATHER_REPOSITORY = Symbol('WEATHER_REPOSITORY');

export interface WeatherRepository {
  findFreshSnapshot(
    provinceCode: string,
    communeCode: string,
    now: Date,
  ): Promise<WeatherSnapshot | null>;
  findFreshSnapshotAt(
    latitude: number,
    longitude: number,
    now: Date,
  ): Promise<WeatherSnapshot | null>;
  ingestSnapshot(
    input: {
      snapshot: WeatherSnapshotInput;
      alerts: NormalizedAlert[];
    },
    tx?: Prisma.TransactionClient,
  ): Promise<{ snapshot: WeatherSnapshot; createdAlerts: WeatherAlert[] }>;
  findActiveAlerts(now: Date): Promise<WeatherAlert[]>;
}
