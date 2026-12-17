import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalWeatherProvider } from '../local-weather.provider.js';
import {
  createWeatherProvider,
  OpenMeteoWeatherProvider,
} from '../open-meteo.provider.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LocalWeatherProvider (dev primary)', () => {
  it('returns deterministic snapshot with refresh TTL and no fake alerts', async () => {
    const config = new ConfigService({ WEATHER_REFRESH_MINUTES: 15 });
    const provider = new LocalWeatherProvider(config);
    const first = await provider.fetchForecast({
      provinceCode: '01',
      communeCode: '00001',
      latitude: 21,
      longitude: 105,
    });
    const second = await provider.fetchForecast({
      provinceCode: '01',
      communeCode: '00001',
      latitude: 21,
      longitude: 105,
    });

    expect(first.snapshot.source).toBe('local-dev');
    expect(first.alerts).toEqual([]);
    expect(first.snapshot.current).toEqual(second.snapshot.current);
    const ttlMs =
      first.snapshot.validUntil.getTime() -
      (first.snapshot.fetchedAt?.getTime() ?? 0);
    expect(ttlMs).toBe(15 * 60_000);
  });

  it('is selected only when WEATHER_PROVIDER=local', () => {
    expect(
      createWeatherProvider(new ConfigService({ WEATHER_PROVIDER: 'local' })),
    ).toBeInstanceOf(LocalWeatherProvider);
    expect(
      createWeatherProvider(
        new ConfigService({ WEATHER_PROVIDER: 'open-meteo' }),
      ),
    ).toBeInstanceOf(OpenMeteoWeatherProvider);
    expect(createWeatherProvider(new ConfigService({}))).toBeInstanceOf(
      OpenMeteoWeatherProvider,
    );
  });
});

describe('OpenMeteoWeatherProvider alerts feed', () => {
  const baseConfig = {
    WEATHER_BASE_URL: 'https://weather.example.test',
    WEATHER_ALERTS_URL: 'https://weather.example.test/alerts.json',
    WEATHER_TIMEOUT_MS: 2_000,
    WEATHER_REFRESH_MINUTES: 30,
  };

  it('maps normalized provider alerts from configured JSON feed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            current: { temperature_2m: 25 },
            hourly: [],
            daily: [],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            alerts: [
              {
                provinceCodes: ['01'],
                communeCodes: ['00001'],
                type: 'HEAVY_RAIN',
                severity: 'WARNING',
                title: 'Mưa lớn',
                message: 'Mưa lớn 24h tới',
                validFrom: '2026-12-17T00:00:00.000Z',
                validTo: '2026-12-18T00:00:00.000Z',
                source: 'vn-alerts',
                externalAlertId: 'ext-1',
              },
            ],
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const provider = new OpenMeteoWeatherProvider(
      new ConfigService(baseConfig),
    );

    const result = await provider.fetchForecast({
      provinceCode: '01',
      communeCode: '00001',
      latitude: 21,
      longitude: 105,
    });

    expect(result.snapshot.source).toBe('open-meteo');
    expect(result.alerts).toEqual([
      expect.objectContaining({
        provinceCodes: ['01'],
        communeCodes: ['00001'],
        type: 'HEAVY_RAIN',
        severity: 'WARNING',
        title: 'Mưa lớn',
        source: 'vn-alerts',
        externalAlertId: 'ext-1',
        validFrom: new Date('2026-12-17T00:00:00.000Z'),
        validTo: new Date('2026-12-18T00:00:00.000Z'),
      }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'https://weather.example.test/alerts.json',
    );
  });

  it('fails closed when the alerts feed is unreachable or malformed', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ current: {} }), { status: 200 }),
        )
        .mockRejectedValueOnce(new Error('alerts down')),
    );
    const provider = new OpenMeteoWeatherProvider(
      new ConfigService(baseConfig),
    );
    await expect(
      provider.fetchForecast({
        provinceCode: '01',
        communeCode: '00001',
        latitude: 21,
        longitude: 105,
      }),
    ).rejects.toMatchObject({
      code: 'WEATHER_PROVIDER_UNAVAILABLE',
      httpStatus: 503,
    });

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ current: {} }), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ alerts: 'not-an-array' }), {
            status: 200,
          }),
        ),
    );
    await expect(
      provider.fetchForecast({
        provinceCode: '01',
        communeCode: '00001',
        latitude: 21,
        longitude: 105,
      }),
    ).rejects.toMatchObject({
      code: 'WEATHER_PROVIDER_UNAVAILABLE',
      httpStatus: 503,
    });
  });
});
