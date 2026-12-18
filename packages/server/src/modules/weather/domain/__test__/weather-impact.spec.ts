import { describe, expect, it } from 'vitest';
import {
  COLD_TEMPERATURE_C,
  evaluateWeatherImpact,
  HEAT_TEMPERATURE_C,
  HEAVY_RAIN_MM,
  STORM_WIND_KMH,
  WEATHER_IMPACT_POLICY_VERSION,
  type WeatherImpactUnitInput,
} from '../weather-impact.js';

const NOW = new Date('2026-12-18T03:00:00.000Z'); // 10:00 Vietnam

const ACTIVE_UNITS: WeatherImpactUnitInput[] = [
  {
    id: 'unit-leafy',
    domain: 'CROP',
    speciesId: 'CROP_CABBAGE_SWEET',
    speciesLabel: 'Cải ngọt',
    status: 'ACTIVE',
    startDate: '2026-12-15T00:00:00.000Z',
  },
  {
    id: 'unit-fruiting',
    domain: 'CROP',
    speciesId: 'CROP_TOMATO',
    speciesLabel: 'Cà chua',
    status: 'ACTIVE',
    startDate: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'unit-livestock',
    domain: 'LIVESTOCK',
    speciesId: null,
    speciesLabel: 'Gà',
    status: 'ACTIVE',
    startDate: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'unit-aqua',
    domain: 'AQUA',
    speciesId: null,
    speciesLabel: 'Cá',
    status: 'ACTIVE',
    startDate: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'unit-missing-species',
    domain: 'CROP',
    speciesId: null,
    speciesLabel: null,
    status: 'ACTIVE',
    startDate: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'unit-inactive',
    domain: 'CROP',
    speciesId: 'CROP_CABBAGE_SWEET',
    speciesLabel: 'Cải ngọt',
    status: 'HARVESTED',
    startDate: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'unit-closed',
    domain: 'LIVESTOCK',
    speciesId: null,
    speciesLabel: 'Vịt',
    status: 'CLOSED',
    startDate: '2026-11-01T00:00:00.000Z',
  },
];

describe('weather-impact.v1 policy', () => {
  it('returns no impacts and no affected units when weather is calm', () => {
    const result = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: {
          temperature_2m: 26,
          precipitation: 0,
          wind_speed_10m: 5,
        },
        daily: [
          {
            time: '2026-12-18',
            temperature_2m_max: 28,
            temperature_2m_min: 20,
            precipitation_sum: 1,
          },
        ],
      },
      alerts: [],
      units: ACTIVE_UNITS,
    });
    expect(result).toEqual({
      policyVersion: WEATHER_IMPACT_POLICY_VERSION,
      affectedUnitIds: [],
      impacts: [],
      missingData: [],
    });
  });

  it('maps heavy rain alerts to generic and per-domain impacts inside active units only', () => {
    const result = evaluateWeatherImpact({
      now: NOW,
      snapshot: { current: {}, daily: [] },
      alerts: [
        {
          id: 'alert-rain',
          type: 'HEAVY_RAIN',
          severity: 'WARNING',
          validFrom: '2026-12-18T00:00:00.000Z',
          validTo: '2026-12-19T00:00:00.000Z',
        },
      ],
      units: ACTIVE_UNITS,
    });

    expect(result.policyVersion).toBe(WEATHER_IMPACT_POLICY_VERSION);
    expect(result.affectedUnitIds).toEqual([
      'unit-aqua',
      'unit-fruiting',
      'unit-leafy',
      'unit-livestock',
      'unit-missing-species',
    ]);
    expect(result.affectedUnitIds).not.toContain('unit-inactive');
    expect(result.affectedUnitIds).not.toContain('unit-closed');

    const generic = result.impacts.find(
      (item) => item.code === 'HEAVY_RAIN.GENERIC',
    );
    expect(generic).toMatchObject({
      unitId: null,
      severity: 'WARNING',
      signal: 'HEAVY_RAIN',
      policyVersion: WEATHER_IMPACT_POLICY_VERSION,
      action: 'POSTPONE_OUTDOOR',
    });
    expect(generic?.description).toMatch(/Mưa lớn/);
    expect(generic?.recommendation).toMatch(/thoát nước/);

    const leafy = result.impacts.find((item) => item.unitId === 'unit-leafy');
    expect(leafy).toMatchObject({
      code: 'HEAVY_RAIN.CROP.LEAFY',
      unitId: 'unit-leafy',
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
      lifecycle: 'SEEDLING',
      severity: 'WARNING',
      policyVersion: WEATHER_IMPACT_POLICY_VERSION,
      action: 'COVER_PLANTS',
    });
    expect(leafy?.description).toContain('Cây/con non');
    expect(leafy?.recommendation).toMatch(/tạm hoãn tưới/);

    const fruiting = result.impacts.find(
      (item) => item.unitId === 'unit-fruiting',
    );
    expect(fruiting).toMatchObject({
      code: 'HEAVY_RAIN.CROP.FRUITING',
      lifecycle: 'ESTABLISHED',
      action: 'CHECK_DRAINAGE',
    });

    const livestock = result.impacts.find(
      (item) => item.unitId === 'unit-livestock',
    );
    expect(livestock?.code).toBe('HEAVY_RAIN.LIVESTOCK');
    expect(livestock?.action).toBe('PROTECT_ANIMALS');
    expect(livestock?.description).toMatch(/vật nuôi/);

    const aqua = result.impacts.find((item) => item.unitId === 'unit-aqua');
    expect(aqua?.code).toBe('HEAVY_RAIN.AQUA');
    expect(aqua?.action).toBe('PROTECT_AQUA');

    const missing = result.impacts.find(
      (item) => item.unitId === 'unit-missing-species',
    );
    expect(missing).toMatchObject({
      code: 'HEAVY_RAIN.CROP.GENERIC',
      missingData: ['speciesId'],
    });
    expect(missing?.speciesId).toBeUndefined();
    expect(result.missingData).toEqual(
      expect.arrayContaining([
        { unitId: 'unit-missing-species', fields: ['speciesId'] },
      ]),
    );
    expect(result.impacts.some((item) => item.unitId === 'unit-inactive')).toBe(
      false,
    );
  });

  it('never guesses a species for unknown species ids', () => {
    const result = evaluateWeatherImpact({
      now: NOW,
      alerts: [{ type: 'HEAT', severity: 'WARNING' }],
      units: [
        {
          id: 'unit-unknown',
          domain: 'CROP',
          speciesId: 'CROP_UNKNOWN_X',
          speciesLabel: 'Cây lạ',
          status: 'ACTIVE',
        },
      ],
    });
    const impact = result.impacts.find(
      (item) => item.unitId === 'unit-unknown',
    );
    expect(impact?.code).toBe('HEAT.CROP.GENERIC');
    expect(impact?.speciesId).toBe('CROP_UNKNOWN_X');
    expect(impact?.missingData).toBeUndefined();
    expect(result.missingData).toEqual([]);
  });

  it('flags missing domain without guessing a unit-specific impact', () => {
    const result = evaluateWeatherImpact({
      now: NOW,
      alerts: [{ type: 'STORM', severity: 'WARNING' }],
      units: [
        {
          id: 'unit-no-domain',
          domain: null,
          speciesId: 'CROP_TOMATO',
          speciesLabel: 'Cà chua',
          status: 'ACTIVE',
        },
      ],
    });
    expect(result.affectedUnitIds).toEqual(['unit-no-domain']);
    expect(
      result.impacts.filter((item) => item.unitId === 'unit-no-domain'),
    ).toEqual([]);
    expect(result.missingData).toEqual([
      { unitId: 'unit-no-domain', fields: ['domain'] },
    ]);
  });

  it('applies heavy rain threshold from current and daily snapshot data', () => {
    const atThreshold = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { precipitation: HEAVY_RAIN_MM },
        daily: [],
      },
      alerts: [],
      units: [],
    });
    expect(atThreshold.impacts.map((item) => item.code)).toEqual([
      'HEAVY_RAIN.GENERIC',
    ]);
    expect(atThreshold.impacts[0]?.severity).toBe('WARNING');

    const belowThreshold = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { precipitation: HEAVY_RAIN_MM - 0.1 },
        daily: [
          {
            time: '2026-12-18',
            precipitation_sum: HEAVY_RAIN_MM - 0.1,
          },
        ],
      },
      alerts: [],
      units: [],
    });
    expect(belowThreshold.impacts).toEqual([]);

    const dailyAtThreshold = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { precipitation: 0 },
        daily: [{ time: '2026-12-18', precipitation_sum: HEAVY_RAIN_MM }],
      },
      alerts: [],
      units: [],
    });
    expect(dailyAtThreshold.impacts[0]?.code).toBe('HEAVY_RAIN.GENERIC');
  });

  it('maps heat alerts and temperature thresholds with max severity merge', () => {
    const alertOnly = evaluateWeatherImpact({
      now: NOW,
      alerts: [{ type: 'HEAT', severity: 'SEVERE' }],
      units: [],
    });
    expect(alertOnly.impacts[0]).toMatchObject({
      code: 'HEAT.GENERIC',
      severity: 'SEVERE',
      description: expect.stringMatching(/Nắng gắt/),
    });

    const thresholdOnly = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { temperature_2m: HEAT_TEMPERATURE_C },
        daily: [],
      },
      alerts: [],
      units: [],
    });
    expect(thresholdOnly.impacts[0]).toMatchObject({
      code: 'HEAT.GENERIC',
      severity: 'WARNING',
    });

    const belowThreshold = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { temperature_2m: HEAT_TEMPERATURE_C - 0.1 },
        daily: [
          {
            time: '2026-12-18',
            temperature_2m_max: HEAT_TEMPERATURE_C - 0.1,
            precipitation_sum: 0,
          },
        ],
      },
      alerts: [],
      units: [],
    });
    expect(belowThreshold.impacts).toEqual([]);

    const merged = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { temperature_2m: HEAT_TEMPERATURE_C + 2 },
        daily: [],
      },
      alerts: [{ type: 'HEAT', severity: 'WATCH' }],
      units: [],
    });
    expect(merged.impacts[0]?.severity).toBe('WARNING');
  });

  it('maps cold alerts and temperature thresholds', () => {
    const alertCold = evaluateWeatherImpact({
      now: NOW,
      alerts: [{ type: 'COLD', severity: 'WARNING' }],
      units: [],
    });
    expect(alertCold.impacts[0]).toMatchObject({
      code: 'COLD.GENERIC',
      severity: 'WARNING',
      description: expect.stringMatching(/Rét/),
    });

    const thresholdCold = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { temperature_2m: COLD_TEMPERATURE_C },
        daily: [],
      },
      alerts: [],
      units: [],
    });
    expect(thresholdCold.impacts[0]).toMatchObject({
      code: 'COLD.GENERIC',
      severity: 'WATCH',
    });

    const dailyMinCold = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { temperature_2m: COLD_TEMPERATURE_C + 5 },
        daily: [
          {
            time: '2026-12-18',
            temperature_2m_min: COLD_TEMPERATURE_C - 1,
            precipitation_sum: 0,
          },
        ],
      },
      alerts: [],
      units: [],
    });
    expect(dailyMinCold.impacts[0]?.code).toBe('COLD.GENERIC');

    const warm = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { temperature_2m: COLD_TEMPERATURE_C + 0.1 },
        daily: [],
      },
      alerts: [],
      units: [],
    });
    expect(warm.impacts).toEqual([]);
  });

  it('maps storm alerts and wind thresholds', () => {
    const alertStorm = evaluateWeatherImpact({
      now: NOW,
      alerts: [{ type: 'STORM', severity: 'SEVERE' }],
      units: [],
    });
    expect(alertStorm.impacts[0]).toMatchObject({
      code: 'STORM.GENERIC',
      severity: 'SEVERE',
      description: expect.stringMatching(/Bão/),
    });

    const windStorm = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { wind_speed_10m: STORM_WIND_KMH },
        daily: [],
      },
      alerts: [],
      units: [],
    });
    expect(windStorm.impacts[0]).toMatchObject({
      code: 'STORM.GENERIC',
      severity: 'WARNING',
    });

    const calm = evaluateWeatherImpact({
      now: NOW,
      snapshot: {
        current: { wind_speed_10m: STORM_WIND_KMH - 0.1 },
        daily: [],
      },
      alerts: [],
      units: [],
    });
    expect(calm.impacts).toEqual([]);
  });

  it('ignores OTHER, expired and future alerts', () => {
    const result = evaluateWeatherImpact({
      now: NOW,
      alerts: [
        { type: 'OTHER', severity: 'SEVERE' },
        {
          type: 'HEAVY_RAIN',
          severity: 'WARNING',
          validTo: NOW.toISOString(),
        },
        {
          type: 'HEAT',
          severity: 'WARNING',
          validFrom: new Date(NOW.getTime() + 60_000).toISOString(),
        },
      ],
      units: [],
    });
    expect(result.impacts).toEqual([]);
  });

  it('uses Vietnam business dates for daily forecast rows and lifecycle', () => {
    // 2026-12-18T18:00Z is 2026-12-19 01:00 in Vietnam.
    const nowVnNextDay = new Date('2026-12-18T18:00:00.000Z');
    const result = evaluateWeatherImpact({
      now: nowVnNextDay,
      snapshot: {
        current: {},
        daily: [
          // Vietnam yesterday: must be ignored.
          { time: '2026-12-18', precipitation_sum: 60 },
          // Vietnam today: triggers heavy rain.
          { time: '2026-12-19', precipitation_sum: HEAVY_RAIN_MM },
        ],
      },
      alerts: [],
      units: [
        {
          id: 'unit-seedling',
          domain: 'CROP',
          speciesId: 'CROP_CABBAGE_SWEET',
          speciesLabel: 'Cải ngọt',
          status: 'ACTIVE',
          // 2026-12-05T17:30Z is 2026-12-06 00:30 VN → 13 days before 12-19.
          startDate: '2026-12-05T17:30:00.000Z',
        },
        {
          id: 'unit-established',
          domain: 'CROP',
          speciesId: 'CROP_TOMATO',
          speciesLabel: 'Cà chua',
          status: 'ACTIVE',
          // 2026-12-04T16:30Z is 2026-12-04 23:30 VN → 15 days before 12-19.
          startDate: '2026-12-04T16:30:00.000Z',
        },
      ],
    });
    expect(result.impacts.find((item) => item.unitId === null)?.code).toBe(
      'HEAVY_RAIN.GENERIC',
    );
    expect(
      result.impacts.find((item) => item.unitId === 'unit-seedling')?.lifecycle,
    ).toBe('SEEDLING');
    expect(
      result.impacts.find((item) => item.unitId === 'unit-established')
        ?.lifecycle,
    ).toBe('ESTABLISHED');

    const ignoredYesterday = evaluateWeatherImpact({
      now: nowVnNextDay,
      snapshot: {
        current: {},
        daily: [{ time: '2026-12-18', precipitation_sum: 60 }],
      },
      alerts: [],
      units: [],
    });
    expect(ignoredYesterday.impacts).toEqual([]);
  });
});
