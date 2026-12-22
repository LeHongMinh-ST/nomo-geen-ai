import { Injectable } from '@nestjs/common';
import { Prisma, type WeatherAlert } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import type {
  NormalizedAlert,
  WeatherSnapshotInput,
} from '../domain/weather.js';
import type { WeatherRepository } from '../domain/weather.repository.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaWeatherRepository implements WeatherRepository {
  constructor(private readonly prisma: PrismaService) {}

  findFreshSnapshot(provinceCode: string, communeCode: string, now: Date) {
    return this.prisma.weatherSnapshot.findFirst({
      where: {
        provinceCode: provinceCode.toUpperCase(),
        communeCode: communeCode.toUpperCase(),
        latitude: null,
        longitude: null,
        validUntil: { gt: now },
      },
      orderBy: { fetchedAt: 'desc' },
    });
  }

  findFreshSnapshotAt(latitude: number, longitude: number, now: Date) {
    return this.prisma.weatherSnapshot.findFirst({
      where: {
        latitude,
        longitude,
        validUntil: { gt: now },
      },
      orderBy: { fetchedAt: 'desc' },
    });
  }

  async ingestSnapshot(
    input: { snapshot: WeatherSnapshotInput; alerts: NormalizedAlert[] },
    tx?: Prisma.TransactionClient,
  ) {
    const run = async (db: Prisma.TransactionClient) => {
      const snapshot = await db.weatherSnapshot.create({
        data: {
          id: uuidv7(),
          provinceCode: input.snapshot.provinceCode.toUpperCase(),
          communeCode: input.snapshot.communeCode.toUpperCase(),
          latitude: input.snapshot.latitude ?? null,
          longitude: input.snapshot.longitude ?? null,
          observedAt: input.snapshot.observedAt,
          validFrom: input.snapshot.validFrom,
          validUntil: input.snapshot.validUntil,
          current: json(input.snapshot.current),
          hourly: json(input.snapshot.hourly ?? []),
          daily: json(input.snapshot.daily ?? []),
          source: input.snapshot.source,
          fetchedAt: input.snapshot.fetchedAt ?? new Date(),
        },
      });
      const createdAlerts: WeatherAlert[] = [];
      for (const alert of input.alerts) {
        const existing = await db.weatherAlert.findFirst({
          where: {
            source: alert.source,
            externalAlertId: alert.externalAlertId,
            validFrom: alert.validFrom,
          },
        });
        if (existing) continue;
        createdAlerts.push(
          await db.weatherAlert.create({
            data: {
              id: uuidv7(),
              provinceCodes: json(alert.provinceCodes),
              communeCodes: json(alert.communeCodes),
              type: alert.type,
              severity: alert.severity,
              title: alert.title,
              message: alert.message,
              validFrom: alert.validFrom,
              validTo: alert.validTo,
              source: alert.source,
              externalAlertId: alert.externalAlertId,
              status: alert.status,
            },
          }),
        );
      }
      return { snapshot, createdAlerts };
    };
    if (tx) return run(tx);
    return this.prisma.$transaction(run);
  }

  findActiveAlerts(now: Date) {
    return this.prisma.weatherAlert.findMany({
      where: {
        status: 'ACTIVE',
        validFrom: { lte: now },
        validTo: { gt: now },
      },
      orderBy: [{ severity: 'desc' }, { validTo: 'asc' }],
    });
  }
}
