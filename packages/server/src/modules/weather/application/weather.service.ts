import { Inject, Injectable, Logger } from '@nestjs/common';
import type { WeatherAlert, WeatherSnapshot } from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { badRequest } from '../../../shared/errors/domain-error.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { ReferenceCatalogService } from '../../knowledge/application/reference-catalog.service.js';
import {
  alertAppliesToLocation,
  assertSnapshotFresh,
  assertSnapshotInput,
  normalizeAlert,
  normalizeWeatherCoordinates,
  type WeatherAlertInput,
  type WeatherCoordinates,
  type WeatherSnapshotInput,
} from '../domain/weather.js';
import {
  WEATHER_REPOSITORY,
  type WeatherRepository,
} from '../domain/weather.repository.js';
import { evaluateWeatherImpact } from '../domain/weather-impact.js';
import {
  WEATHER_PROVIDER,
  type WeatherProviderPort,
} from '../domain/weather-provider.port.js';

export interface IngestWeatherInput {
  provinceCode: string;
  communeCode: string;
  observedAt: string;
  validFrom: string;
  validUntil: string;
  current: Record<string, unknown>;
  hourly?: unknown[];
  daily?: unknown[];
  source?: string;
  alerts?: Array<{
    provinceCodes?: string[];
    communeCodes?: string[];
    type?: string;
    severity?: string;
    title: string;
    message: string;
    validFrom: string;
    validTo: string;
    source?: string;
    externalAlertId?: string;
  }>;
}

@Injectable()
export class WeatherService {
  private readonly logger = new Logger(WeatherService.name);

  constructor(
    @Inject(WEATHER_REPOSITORY)
    private readonly repo: WeatherRepository,
    @Inject(WEATHER_PROVIDER)
    private readonly provider: WeatherProviderPort,
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly households: HouseholdService,
    private readonly catalog: ReferenceCatalogService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Refresh every active household location whose snapshot is missing or past
   * its TTL (`WEATHER_REFRESH_MINUTES`). Provider failures are logged per
   * location; no deterministic fallback snapshot is written.
   */
  async refreshActiveLocations() {
    const locations = await this.households.findActiveLocations();
    const now = this.clock.now();
    const summary = {
      locations: locations.length,
      refreshed: 0,
      fresh: 0,
      failed: 0,
    };
    for (const location of locations) {
      const provinceCode = location.provinceCode.toUpperCase();
      const communeCode = location.communeCode.toUpperCase();
      const fresh = await this.repo.findFreshSnapshot(
        provinceCode,
        communeCode,
        now,
      );
      if (fresh) {
        summary.fresh += 1;
        continue;
      }
      try {
        await this.refreshFromProvider(provinceCode, communeCode);
        summary.refreshed += 1;
      } catch (error) {
        summary.failed += 1;
        this.logger.warn(
          `Weather refresh failed for ${provinceCode}/${communeCode}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return summary;
  }

  async getCurrent(
    householdId: string,
    query: {
      provinceCode?: string;
      communeCode?: string;
      latitude?: number;
      longitude?: number;
    } = {},
  ) {
    let provinceCode = query.provinceCode?.trim().toUpperCase();
    let communeCode = query.communeCode?.trim().toUpperCase();
    if ((provinceCode && !communeCode) || (!provinceCode && communeCode)) {
      throw badRequest('INVALID_LOCATION', 'Cần gửi đủ mã tỉnh và mã xã.');
    }
    const requestedCoordinates = normalizeWeatherCoordinates(
      query.latitude,
      query.longitude,
    );
    if (!provinceCode || !communeCode) {
      const { household } = await this.households.getHousehold(householdId);
      provinceCode = household.provinceCode;
      communeCode = household.communeCode;
    }
    const location = { provinceCode, communeCode };
    const now = this.clock.now();
    let snapshot: WeatherSnapshot | null = requestedCoordinates
      ? await this.repo.findFreshSnapshotAt(
          requestedCoordinates.latitude,
          requestedCoordinates.longitude,
          now,
        )
      : await this.repo.findFreshSnapshot(provinceCode, communeCode, now);
    let unavailableReason: string | null = null;
    if (!snapshot) {
      try {
        const refreshed = await this.refreshFromProvider(
          provinceCode,
          communeCode,
          requestedCoordinates ?? undefined,
        );
        snapshot = refreshed.snapshot;
      } catch (error) {
        unavailableReason =
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          typeof error.code === 'string'
            ? error.code
            : 'WEATHER_PROVIDER_UNAVAILABLE';
      }
    }
    const [alerts, units] = await Promise.all([
      this.alertsFor(provinceCode, communeCode, now),
      this.prisma.productionUnit.findMany({
        where: {
          status: 'ACTIVE',
          site: { farm: { householdId } },
        },
        select: {
          id: true,
          domain: true,
          speciesId: true,
          speciesLabel: true,
          status: true,
          startDate: true,
        },
        orderBy: { id: 'asc' },
      }),
    ]);
    const freshSnapshot =
      snapshot && assertSnapshotFresh(snapshot, now)
        ? requestedCoordinates
          ? { ...snapshot, provinceCode, communeCode }
          : snapshot
        : null;
    const impact = evaluateWeatherImpact({
      now,
      snapshot: freshSnapshot,
      alerts,
      units,
    });
    const impactView = {
      policyVersion: impact.policyVersion,
      affectedUnitIds: impact.affectedUnitIds,
      impacts: impact.impacts,
      missingData: impact.missingData,
    };
    if (!freshSnapshot) {
      return {
        available: false,
        reason: unavailableReason ?? 'WEATHER_UNAVAILABLE',
        location,
        alerts: alerts.map(presentAlert),
        ...impactView,
      };
    }
    return {
      available: true,
      location,
      snapshot: presentSnapshot(freshSnapshot),
      alerts: alerts.map(presentAlert),
      stale: false,
      ...impactView,
    };
  }

  async ingest(input: IngestWeatherInput) {
    const snapshot: WeatherSnapshotInput = {
      provinceCode: input.provinceCode,
      communeCode: input.communeCode,
      observedAt: new Date(input.observedAt),
      validFrom: new Date(input.validFrom),
      validUntil: new Date(input.validUntil),
      current: input.current,
      hourly: input.hourly ?? [],
      daily: input.daily ?? [],
      source: input.source ?? 'manual-ingest',
      fetchedAt: this.clock.now(),
    };
    assertSnapshotInput(snapshot);
    const alerts = (input.alerts ?? []).map((alert) =>
      normalizeAlert({
        provinceCodes: alert.provinceCodes,
        communeCodes: alert.communeCodes,
        type: alert.type,
        severity: alert.severity,
        title: alert.title,
        message: alert.message,
        validFrom: new Date(alert.validFrom),
        validTo: new Date(alert.validTo),
        source: alert.source ?? input.source ?? 'manual-ingest',
        externalAlertId: alert.externalAlertId,
      }),
    );
    const result = await this.ingestSnapshotAndEvents(snapshot, alerts);
    return {
      snapshot: presentSnapshot(result.snapshot),
      createdAlerts: result.createdAlerts.length,
    };
  }

  private async refreshFromProvider(
    provinceCode: string,
    communeCode: string,
    requestedCoordinates?: WeatherCoordinates,
  ) {
    let coordinates: { lat: number; lon: number } | null;
    if (requestedCoordinates) {
      coordinates = {
        lat: requestedCoordinates.latitude,
        lon: requestedCoordinates.longitude,
      };
    } else {
      try {
        coordinates = await this.catalog.getLocationCoordinates(
          provinceCode,
          communeCode,
        );
      } catch {
        coordinates = null;
      }
    }
    if (!coordinates) {
      throw badRequest(
        'LOCATION_COORDINATES_UNAVAILABLE',
        'Chưa có tọa độ cho địa bàn này.',
      );
    }
    const forecast = await this.provider.fetchForecast({
      provinceCode,
      communeCode,
      latitude: coordinates.lat,
      longitude: coordinates.lon,
    });
    assertSnapshotInput(forecast.snapshot);
    const snapshot: WeatherSnapshotInput = requestedCoordinates
      ? {
          ...forecast.snapshot,
          latitude: requestedCoordinates.latitude,
          longitude: requestedCoordinates.longitude,
        }
      : forecast.snapshot;
    return this.ingestSnapshotAndEvents(
      snapshot,
      forecast.alerts.map((alert: WeatherAlertInput) => normalizeAlert(alert)),
    );
  }

  private async ingestSnapshotAndEvents(
    snapshot: WeatherSnapshotInput,
    alerts: ReturnType<typeof normalizeAlert>[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const result = await this.repo.ingestSnapshot({ snapshot, alerts }, tx);
      const now = this.clock.now();
      for (const alert of result.createdAlerts) {
        if (
          alert.validFrom.getTime() > now.getTime() ||
          alert.validTo.getTime() <= now.getTime()
        ) {
          continue;
        }
        await this.outbox.add(tx, {
          type: 'weather.alert.raised',
          aggregateId: alert.id,
          householdId: null,
          payload: {
            alertId: alert.id,
            provinceCodes: asStringArray(alert.provinceCodes),
            communeCodes: asStringArray(alert.communeCodes),
            title: alert.title,
            message: alert.message,
            severity: alert.severity,
            validFrom: alert.validFrom.toISOString(),
            validTo: alert.validTo.toISOString(),
          },
        });
      }
      return result;
    });
  }

  private async alertsFor(
    provinceCode: string,
    communeCode: string,
    now: Date,
  ): Promise<WeatherAlert[]> {
    const alerts = await this.repo.findActiveAlerts(now);
    return alerts.filter((alert) =>
      alertAppliesToLocation(alert, provinceCode, communeCode),
    );
  }
}

function presentSnapshot(snapshot: {
  id: string;
  provinceCode: string;
  communeCode: string;
  observedAt: Date;
  validFrom: Date;
  validUntil: Date;
  current: unknown;
  hourly: unknown;
  daily: unknown;
  source: string;
  fetchedAt: Date;
}) {
  return {
    snapshotId: snapshot.id,
    location: {
      provinceCode: snapshot.provinceCode,
      communeCode: snapshot.communeCode,
    },
    observedAt: snapshot.observedAt,
    validFrom: snapshot.validFrom,
    validUntil: snapshot.validUntil,
    current: snapshot.current,
    hourly: snapshot.hourly,
    daily: snapshot.daily,
    source: snapshot.source,
    fetchedAt: snapshot.fetchedAt,
  };
}

function presentAlert(alert: WeatherAlert) {
  return {
    alertId: alert.id,
    type: alert.type,
    severity: alert.severity,
    title: alert.title,
    message: alert.message,
    validFrom: alert.validFrom,
    validTo: alert.validTo,
    source: alert.source,
    status: alert.status,
  };
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
