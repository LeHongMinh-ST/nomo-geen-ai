import { describe, expect, it, vi } from 'vitest';
import {
  normalizeWeatherCoordinates,
  type WeatherSnapshotInput,
} from '../../domain/weather.js';
import { WeatherService } from '../weather.service.js';

const now = new Date('2026-12-22T03:00:00.000Z');

interface SnapshotRow {
  id: string;
  provinceCode: string;
  communeCode: string;
  latitude: number | null;
  longitude: number | null;
  observedAt: Date;
  validFrom: Date;
  validUntil: Date;
  current: Record<string, unknown>;
  hourly: unknown[];
  daily: unknown[];
  source: string;
  fetchedAt: Date;
  createdAt: Date;
}

function setup() {
  const rows: SnapshotRow[] = [];
  const repo = {
    findFreshSnapshot: vi.fn(
      async (provinceCode: string, communeCode: string) => {
        return (
          rows.find(
            (row) =>
              row.provinceCode === provinceCode &&
              row.communeCode === communeCode &&
              row.latitude == null &&
              row.longitude == null &&
              row.validUntil > now,
          ) ?? null
        );
      },
    ),
    findFreshSnapshotAt: vi.fn(async (latitude: number, longitude: number) => {
      return (
        rows.find(
          (row) =>
            row.latitude === latitude &&
            row.longitude === longitude &&
            row.validUntil > now,
        ) ?? null
      );
    }),
    ingestSnapshot: vi.fn(
      async ({ snapshot }: { snapshot: WeatherSnapshotInput }) => {
        const row = {
          id: `snapshot-${rows.length + 1}`,
          provinceCode: snapshot.provinceCode,
          communeCode: snapshot.communeCode,
          latitude: snapshot.latitude ?? null,
          longitude: snapshot.longitude ?? null,
          observedAt: snapshot.observedAt,
          validFrom: snapshot.validFrom,
          validUntil: snapshot.validUntil,
          current: snapshot.current,
          hourly: snapshot.hourly ?? [],
          daily: snapshot.daily ?? [],
          source: snapshot.source,
          fetchedAt: snapshot.fetchedAt ?? now,
          createdAt: now,
        };
        rows.push(row);
        return { snapshot: row, createdAlerts: [] };
      },
    ),
    findActiveAlerts: vi.fn(async () => []),
  };
  const provider = {
    fetchForecast: vi.fn(
      async (input: { provinceCode: string; communeCode: string }) => ({
        snapshot: {
          provinceCode: input.provinceCode,
          communeCode: input.communeCode,
          observedAt: now,
          validFrom: now,
          validUntil: new Date(now.getTime() + 60 * 60_000),
          current: {
            temperature_2m: 25,
            relative_humidity_2m: 78,
            precipitation: 0,
            wind_speed_10m: 5,
          },
          hourly: [],
          daily: [],
          source: 'open-meteo',
          fetchedAt: now,
        },
        alerts: [],
      }),
    ),
  };
  const catalog = {
    getLocationCoordinates: vi.fn(async () => ({ lat: 21, lon: 105 })),
  };
  const service = new WeatherService(
    repo as never,
    provider as never,
    {
      $transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) =>
        run({}),
      ),
      productionUnit: { findMany: vi.fn(async () => []) },
    } as never,
    { add: vi.fn(async () => undefined) } as never,
    {
      getHousehold: vi.fn(async () => ({
        household: { provinceCode: '01', communeCode: '00004' },
      })),
    } as never,
    catalog as never,
    { now: () => now },
  );
  return { service, repo, provider, catalog, rows };
}

describe('WeatherService coordinates', () => {
  it('rounds and validates coordinates', () => {
    expect(normalizeWeatherCoordinates(10.7769, 106.7009)).toEqual({
      latitude: 10.78,
      longitude: 106.7,
    });
    expect(normalizeWeatherCoordinates(undefined, undefined)).toBeNull();
    expect(() => normalizeWeatherCoordinates(10, undefined)).toThrow();
    expect(() => normalizeWeatherCoordinates(91, 106)).toThrow();
  });

  it('fetches and caches the forecast at the requested rounded coordinates', async () => {
    const { service, repo, provider, catalog } = setup();

    const first = await service.getCurrent('hh-1', {
      latitude: 10.7769,
      longitude: 106.7009,
    });
    expect(first.available).toBe(true);
    expect(catalog.getLocationCoordinates).not.toHaveBeenCalled();
    expect(provider.fetchForecast).toHaveBeenCalledWith({
      provinceCode: '01',
      communeCode: '00004',
      latitude: 10.78,
      longitude: 106.7,
    });
    expect(repo.ingestSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        snapshot: expect.objectContaining({
          latitude: 10.78,
          longitude: 106.7,
        }),
      }),
      expect.anything(),
    );

    await service.getCurrent('hh-1', {
      latitude: 10.78,
      longitude: 106.7,
    });
    expect(provider.fetchForecast).toHaveBeenCalledTimes(1);
    expect(repo.findFreshSnapshotAt).toHaveBeenCalledTimes(2);
  });

  it('rejects a half coordinate pair before calling the provider', async () => {
    const { service, provider } = setup();
    await expect(
      service.getCurrent('hh-1', { latitude: 10 }),
    ).rejects.toMatchObject({ code: 'INVALID_LOCATION' });
    expect(provider.fetchForecast).not.toHaveBeenCalled();
  });
});
