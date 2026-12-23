import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { OutboxDispatcher } from '../../../../shared/outbox/outbox.dispatcher.js';
import { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { OutboxHandlers } from '../../../../shared/outbox/outbox-handlers.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import { HouseholdService } from '../../../access-household/application/household.service.js';
import { PrismaAccessRepository } from '../../../access-household/infrastructure/prisma-access.repository.js';
import { NotificationsConsumer } from '../../../notifications/application/notifications.consumer.js';
import { NotificationsService } from '../../../notifications/application/notifications.service.js';
import { PushNotificationService } from '../../../notifications/application/push-notification.service.js';
import { PrismaNotificationRepository } from '../../../notifications/infrastructure/prisma-notification.repository.js';
import { OpenMeteoWeatherProvider } from '../../infrastructure/open-meteo.provider.js';
import { PrismaWeatherRepository } from '../../infrastructure/prisma-weather.repository.js';
import { createWeatherProvider } from '../../infrastructure/weather-provider.factory.js';
import { WeatherService } from '../weather.service.js';
import { WeatherRefreshScheduler } from '../weather-refresh.scheduler.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
// Consumer delivery checks alert validFrom/validTo against the wall clock.
const WEATHER_NOW = new Date();
const TEST_CLOCK = { now: () => WEATHER_NOW };

describeDb('Weather scheduler/alerts integration', () => {
  let prisma: PrismaService;
  let rawClient: PrismaClient;
  let weather: WeatherService;
  let weatherRepo: PrismaWeatherRepository;
  let scheduler: WeatherRefreshScheduler;
  let dispatcher: OutboxDispatcher;
  let households: HouseholdService;
  let outbox: OutboxService;
  let config: ConfigService;
  let fetchMock: Mock;
  let providerAlerts: unknown[] = [];
  let failProvider = false;
  let run = '';
  let codes: {
    provinceA: string;
    communeA1: string;
    communeA2: string;
    provinceB: string;
    communeB1: string;
  };
  let hA: string;
  let hB: string;
  let hC: string;
  let hF: string;
  let householdIds: string[] = [];
  let accountIds: string[] = [];
  const quietConfig = () =>
    new ConfigService({
      WEATHER_BASE_URL: 'https://weather.test',
      WEATHER_ALERTS_URL: 'https://weather.test/alerts.json',
      WEATHER_TIMEOUT_MS: 2_000,
      WEATHER_REFRESH_MINUTES: 60,
      OUTBOX_MAX_ATTEMPTS: 8,
      OUTBOX_WORKER_ENABLED: false,
    });

  const createHousehold = async (input: {
    provinceCode: string;
    communeCode: string;
    status?: 'ACTIVE' | 'ARCHIVED';
    notifyWeather?: boolean;
  }) => {
    const accountId = uuidv7();
    const householdId = uuidv7();
    accountIds.push(accountId);
    householdIds.push(householdId);
    await prisma.account.create({
      data: {
        id: accountId,
        loginIdentifier: `user-${run}-${accountId}@test.local`,
        passwordHash: 'not-a-real-hash',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName: `Hộ test ${run}`,
        provinceCode: input.provinceCode,
        communeCode: input.communeCode,
        status: input.status ?? 'ACTIVE',
        notifyWeather: input.notifyWeather ?? true,
      },
    });
    return householdId;
  };

  beforeAll(async () => {
    rawClient = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await rawClient.$connect();
    prisma = rawClient as unknown as PrismaService;
  });

  afterAll(async () => {
    await rawClient.$disconnect();
  });

  beforeEach(async () => {
    run = Math.random().toString(36).slice(2, 6).toUpperCase();
    codes = {
      provinceA: `P${run}`,
      communeA1: `C${run}1`,
      communeA2: `C${run}2`,
      provinceB: `Q${run}`,
      communeB1: `D${run}1`,
    };
    providerAlerts = [];
    failProvider = false;
    fetchMock = vi.fn(async (url: unknown) => {
      if (failProvider) throw new Error('provider down');
      if (String(url).startsWith('https://weather.test/v1/forecast')) {
        return new Response(
          JSON.stringify({
            current: {
              temperature_2m: 25,
              relative_humidity_2m: 78,
              precipitation: 1.5,
              wind_speed_10m: 5.4,
            },
            hourly: {
              time: ['2026-12-17T00:00'],
              temperature_2m: [25],
              precipitation_probability: [10],
            },
            daily: {
              time: ['2026-12-17'],
              temperature_2m_max: [28],
              temperature_2m_min: [20],
              precipitation_sum: [1.5],
            },
          }),
          { status: 200 },
        );
      }
      if (String(url).startsWith('https://weather.test/alerts.json')) {
        return new Response(JSON.stringify({ alerts: providerAlerts }), {
          status: 200,
        });
      }
      throw new Error(`unexpected fetch: ${String(url)}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    config = quietConfig();
    const accessRepo = new PrismaAccessRepository(prisma);
    households = new HouseholdService(accessRepo);
    // Ignore households from the shared seeded database; this file only owns
    // the synthetic locations/provinces created for the current run.
    const listActiveLocations = households.findActiveLocations.bind(households);
    vi.spyOn(households, 'findActiveLocations').mockImplementation(async () => {
      const locations = await listActiveLocations();
      return locations.filter(
        (location) =>
          location.provinceCode === codes.provinceA ||
          location.provinceCode === codes.provinceB,
      );
    });
    weatherRepo = new PrismaWeatherRepository(prisma);
    outbox = new OutboxService();
    const catalog = {
      getLocationCoordinates: vi.fn().mockResolvedValue({ lat: 21, lon: 105 }),
    };
    weather = new WeatherService(
      weatherRepo,
      new OpenMeteoWeatherProvider(config),
      prisma,
      outbox,
      households,
      catalog as never,
      TEST_CLOCK,
    );
    scheduler = new WeatherRefreshScheduler(weather, config);

    hA = await createHousehold({
      provinceCode: codes.provinceA,
      communeCode: codes.communeA1,
    });
    hB = await createHousehold({
      provinceCode: codes.provinceA,
      communeCode: codes.communeA1,
    });
    hC = await createHousehold({
      provinceCode: codes.provinceA,
      communeCode: codes.communeA2,
    });
    await createHousehold({
      provinceCode: codes.provinceA,
      communeCode: codes.communeA1,
      status: 'ARCHIVED',
    });
    await createHousehold({
      provinceCode: codes.provinceB,
      communeCode: codes.communeB1,
      notifyWeather: true,
    });
    hF = await createHousehold({
      provinceCode: codes.provinceA,
      communeCode: codes.communeA1,
      notifyWeather: false,
    });

    const notifications = new NotificationsService(
      new PrismaNotificationRepository(prisma),
      households,
      new PushNotificationService(
        {
          upsert: async () => undefined,
          deleteByEndpointForAccount: async () => 0,
          deleteById: async () => undefined,
          listByHousehold: async () => [],
        },
        config,
      ),
    );
    const handlers = new OutboxHandlers();
    new NotificationsConsumer(
      handlers,
      notifications,
      households,
    ).onModuleInit();
    // Other integration files clean their outbox rows in parallel; process
    // only this file's weather alert events so a concurrently deleted row
    // cannot fail the shared dispatcher.
    const scopedPrisma: PrismaService = new Proxy(prisma, {
      get(target, prop, receiver) {
        if (prop !== 'outboxEvent') {
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        }
        return new Proxy(target.outboxEvent, {
          get(delegate, method, delegateReceiver) {
            const value = Reflect.get(delegate, method, delegateReceiver);
            if (method === 'findMany') {
              return (args?: Record<string, unknown>) =>
                delegate.findMany({
                  ...(args ?? {}),
                  where: {
                    ...((args?.where as Record<string, unknown> | undefined) ??
                      {}),
                    type: 'weather.alert.raised',
                  },
                } as never);
            }
            return typeof value === 'function' ? value.bind(delegate) : value;
          },
        });
      },
    });
    dispatcher = new OutboxDispatcher(scopedPrisma, handlers, config);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    const alerts = await prisma.weatherAlert.findMany({
      where: { externalAlertId: { startsWith: `alert-${run}` } },
      select: { id: true },
    });
    const alertIds = alerts.map((item) => item.id);
    if (alertIds.length > 0) {
      await prisma.outboxEvent.deleteMany({
        where: { aggregateId: { in: alertIds } },
      });
    }
    await prisma.notification.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    if (alertIds.length > 0) {
      await prisma.weatherAlert.deleteMany({ where: { id: { in: alertIds } } });
    }
    await prisma.weatherSnapshot.deleteMany({
      where: {
        provinceCode: { in: [codes.provinceA, codes.provinceB] },
      },
    });
    await prisma.household.deleteMany({
      where: { id: { in: householdIds } },
    });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    householdIds = [];
    accountIds = [];
  });

  it('refreshes each active location on schedule, honors TTL and skips fresh snapshots', async () => {
    const first = await scheduler.tick();
    expect(first).toEqual({ locations: 3, refreshed: 3, fresh: 0, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(6);
    const snapshots = await prisma.weatherSnapshot.findMany({
      where: {
        provinceCode: { in: [codes.provinceA, codes.provinceB] },
      },
    });
    expect(snapshots).toHaveLength(3);
    const a1 = snapshots.find(
      (item) =>
        item.provinceCode === codes.provinceA &&
        item.communeCode === codes.communeA1,
    );
    expect(a1?.current).toEqual({
      temperature_2m: 25,
      relative_humidity_2m: 78,
      precipitation: 1.5,
      wind_speed_10m: 5.4,
    });
    expect(a1?.hourly).toEqual([
      {
        time: '2026-12-17T00:00',
        temperature_2m: 25,
        precipitation_probability: 10,
      },
    ]);
    expect(a1?.validUntil.getTime()).toBeGreaterThan(
      WEATHER_NOW.getTime() + 59 * 60_000,
    );

    const second = await scheduler.tick();
    expect(second).toEqual({ locations: 3, refreshed: 0, fresh: 3, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(6);

    await prisma.weatherSnapshot.updateMany({
      where: {
        provinceCode: codes.provinceA,
        communeCode: codes.communeA1,
      },
      data: { validUntil: new Date(WEATHER_NOW.getTime() - 1_000) },
    });
    const third = await scheduler.tick();
    expect(third).toEqual({ locations: 3, refreshed: 1, fresh: 2, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it('ingests provider alerts through outbox and dedupes notifications per household', async () => {
    await createHousehold({
      provinceCode: codes.provinceB,
      communeCode: codes.communeA1,
    });
    const now = WEATHER_NOW.getTime();
    providerAlerts = [
      {
        provinceCodes: [codes.provinceA],
        communeCodes: [codes.communeA1],
        type: 'HEAVY_RAIN',
        severity: 'WARNING',
        title: 'Mưa lớn',
        message: 'Mưa lớn khu vực thử nghiệm',
        validFrom: new Date(now - 60_000).toISOString(),
        validTo: new Date(now + 3_600_000).toISOString(),
        source: 'test-feed',
        externalAlertId: `alert-${run}-commune`,
      },
    ];

    await scheduler.tick();
    const alerts = await prisma.weatherAlert.findMany({
      where: { externalAlertId: `alert-${run}-commune` },
    });
    expect(alerts).toHaveLength(1);
    const alert = alerts[0];
    if (!alert) throw new Error('alert not created');
    const events = await prisma.outboxEvent.findMany({
      where: { type: 'weather.alert.raised', aggregateId: alert.id },
    });
    expect(events).toHaveLength(1);

    await dispatcher.processBatch();
    const notifications = await prisma.notification.findMany({
      where: { sourceEventId: `weather:${alert.id}` },
    });
    expect(notifications.map((item) => item.householdId).sort()).toEqual(
      [hA, hB].sort(),
    );
    expect(notifications[0]).toMatchObject({
      category: 'WEATHER_ALERT',
      priority: 'HIGH',
    });

    const event = events[0];
    if (!event) throw new Error('event missing');
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { status: 'PENDING', processedAt: null, availableAt: new Date() },
    });
    await dispatcher.processBatch();
    expect(
      await prisma.notification.count({
        where: { sourceEventId: `weather:${alert.id}` },
      }),
    ).toBe(2);

    await prisma.weatherSnapshot.updateMany({
      where: {
        provinceCode: { in: [codes.provinceA, codes.provinceB] },
      },
      data: { validUntil: new Date(WEATHER_NOW.getTime() - 1_000) },
    });
    await scheduler.tick();
    expect(
      await prisma.weatherAlert.count({
        where: { externalAlertId: `alert-${run}-commune` },
      }),
    ).toBe(1);
    expect(
      await prisma.outboxEvent.count({
        where: { type: 'weather.alert.raised', aggregateId: alert.id },
      }),
    ).toBe(1);
    await dispatcher.processBatch();
    expect(
      await prisma.notification.count({
        where: { sourceEventId: `weather:${alert.id}` },
      }),
    ).toBe(2);
  });

  it('targets all active households in a province for province-wide alerts', async () => {
    const now = WEATHER_NOW.getTime();
    providerAlerts = [
      {
        provinceCodes: [codes.provinceA],
        type: 'STORM',
        severity: 'SEVERE',
        title: 'Bão',
        message: 'Bão toàn tỉnh',
        validFrom: new Date(now - 60_000).toISOString(),
        validTo: new Date(now + 3_600_000).toISOString(),
        source: 'test-feed',
        externalAlertId: `alert-${run}-province`,
      },
    ];

    await scheduler.tick();
    const alert = await prisma.weatherAlert.findFirstOrThrow({
      where: { externalAlertId: `alert-${run}-province` },
    });
    await dispatcher.processBatch();
    const notifications = await prisma.notification.findMany({
      where: { sourceEventId: `weather:${alert.id}` },
    });
    expect(notifications.map((item) => item.householdId).sort()).toEqual(
      [hA, hB, hC, hF].sort(),
    );
    expect(notifications.every((item) => item.priority === 'URGENT')).toBe(
      true,
    );
  });

  it('fails closed when the real provider is down and never serves stale or local fake data', async () => {
    failProvider = true;
    const tick = await scheduler.tick();
    expect(tick).toEqual({ locations: 3, refreshed: 0, fresh: 0, failed: 3 });
    expect(
      await prisma.weatherSnapshot.count({
        where: { provinceCode: { in: [codes.provinceA, codes.provinceB] } },
      }),
    ).toBe(0);

    const unavailable = await weather.getCurrent(hA);
    expect(unavailable).toMatchObject({
      available: false,
      reason: 'WEATHER_PROVIDER_UNAVAILABLE',
      location: {
        provinceCode: codes.provinceA,
        communeCode: codes.communeA1,
      },
      alerts: [],
    });

    await prisma.weatherSnapshot.create({
      data: {
        id: uuidv7(),
        provinceCode: codes.provinceA,
        communeCode: codes.communeA1,
        observedAt: new Date(WEATHER_NOW.getTime() - 7_200_000),
        validFrom: new Date(WEATHER_NOW.getTime() - 7_200_000),
        validUntil: new Date(WEATHER_NOW.getTime() - 3_600_000),
        current: { temperature_2m: 999 },
        source: 'stale-test',
      },
    });
    const stillUnavailable = await weather.getCurrent(hA);
    expect(stillUnavailable.available).toBe(false);
    expect(stillUnavailable.reason).toBe('WEATHER_PROVIDER_UNAVAILABLE');
  });

  it('does not emit outbox for future or expired alerts and filters them from current alerts', async () => {
    const now = WEATHER_NOW.getTime();
    const result = await weather.ingest({
      provinceCode: codes.provinceA,
      communeCode: codes.communeA1,
      observedAt: new Date(now).toISOString(),
      validFrom: new Date(now).toISOString(),
      validUntil: new Date(now + 3_600_000).toISOString(),
      current: {
        temperature_2m: 25,
        relative_humidity_2m: 78,
        precipitation: 1.5,
        wind_speed_10m: 5.4,
      },
      alerts: [
        {
          provinceCodes: [codes.provinceA],
          communeCodes: [codes.communeA1],
          type: 'HEAVY_RAIN',
          severity: 'WARNING',
          title: 'Cảnh báo tương lai',
          message: 'Chưa có hiệu lực',
          validFrom: new Date(now + 3_600_000).toISOString(),
          validTo: new Date(now + 7_200_000).toISOString(),
          source: 'test-ingest',
          externalAlertId: `alert-${run}-future`,
        },
        {
          provinceCodes: [codes.provinceA],
          communeCodes: [codes.communeA1],
          type: 'HEAVY_RAIN',
          severity: 'WARNING',
          title: 'Cảnh báo hết hạn',
          message: 'Đã hết hiệu lực',
          validFrom: new Date(now - 7_200_000).toISOString(),
          validTo: new Date(now - 3_600_000).toISOString(),
          source: 'test-ingest',
          externalAlertId: `alert-${run}-expired`,
        },
        {
          provinceCodes: [codes.provinceA],
          communeCodes: [codes.communeA1],
          type: 'HEAVY_RAIN',
          severity: 'WARNING',
          title: 'Cảnh báo đang hiệu lực',
          message: 'Đang có hiệu lực',
          validFrom: new Date(now - 60_000).toISOString(),
          validTo: new Date(now + 3_600_000).toISOString(),
          source: 'test-ingest',
          externalAlertId: `alert-${run}-active`,
        },
      ],
    });
    expect(result.createdAlerts).toBe(3);

    const alerts = await prisma.weatherAlert.findMany({
      where: {
        externalAlertId: {
          in: [
            `alert-${run}-future`,
            `alert-${run}-expired`,
            `alert-${run}-active`,
          ],
        },
      },
    });
    expect(alerts).toHaveLength(3);
    const activeAlert = alerts.find(
      (item) => item.externalAlertId === `alert-${run}-active`,
    );
    const futureAlert = alerts.find(
      (item) => item.externalAlertId === `alert-${run}-future`,
    );
    const expiredAlert = alerts.find(
      (item) => item.externalAlertId === `alert-${run}-expired`,
    );
    if (!activeAlert || !futureAlert || !expiredAlert) {
      throw new Error('missing ingested alert');
    }
    const events = await prisma.outboxEvent.findMany({
      where: {
        type: 'weather.alert.raised',
        aggregateId: {
          in: [activeAlert.id, futureAlert.id, expiredAlert.id],
        },
      },
    });
    expect(events.map((event) => event.aggregateId)).toEqual([activeAlert.id]);

    const current = await weather.getCurrent(hA);
    expect(current.available).toBe(true);
    expect(current.alerts.map((alert) => alert.alertId)).toEqual([
      activeAlert.id,
    ]);

    await dispatcher.processBatch();
    expect(
      await prisma.notification.count({
        where: { householdId: { in: householdIds } },
      }),
    ).toBe(2);

    for (const alert of [futureAlert, expiredAlert]) {
      await outbox.add(prisma, {
        type: 'weather.alert.raised',
        aggregateId: alert.id,
        householdId: null,
        payload: {
          alertId: alert.id,
          provinceCodes: [codes.provinceA],
          communeCodes: [codes.communeA1],
          title: alert.title,
          message: alert.message,
          severity: alert.severity,
          validFrom: alert.validFrom.toISOString(),
          validTo: alert.validTo.toISOString(),
        },
      });
    }
    await dispatcher.processBatch();
    expect(
      await prisma.notification.count({
        where: { householdId: { in: householdIds } },
      }),
    ).toBe(2);
    expect(
      await prisma.notification.count({
        where: {
          sourceEventId: {
            in: [`weather:${futureAlert.id}`, `weather:${expiredAlert.id}`],
          },
        },
      }),
    ).toBe(0);
  });

  it('supports deterministic local dev provider only when explicitly configured', async () => {
    const localConfig = new ConfigService({
      WEATHER_PROVIDER: 'local',
      WEATHER_REFRESH_MINUTES: 45,
      OUTBOX_MAX_ATTEMPTS: 8,
    });
    const localWeather = new WeatherService(
      weatherRepo,
      createWeatherProvider(localConfig),
      prisma,
      outbox,
      households,
      {
        getLocationCoordinates: vi
          .fn()
          .mockResolvedValue({ lat: 21, lon: 105 }),
      } as never,
      TEST_CLOCK,
    );
    const localScheduler = new WeatherRefreshScheduler(
      localWeather,
      localConfig,
    );

    const tick = await localScheduler.tick();
    expect(tick).toEqual({ locations: 3, refreshed: 3, fresh: 0, failed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    const current = await localWeather.getCurrent(hA);
    expect(current.available).toBe(true);
    expect(current.snapshot?.source).toBe('local-dev');
  });
});
