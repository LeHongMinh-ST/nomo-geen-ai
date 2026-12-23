import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import type { AssistantTool } from '../../domain/assistant-tools.js';
import { authorizeCall, isPlanRateLimited } from '../authorize-call.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

const UNIT_TOOL: AssistantTool = {
  name: 'check_harvest_safety',
  kind: 'READ',
  description: 'test',
  args: {} as AssistantTool['args'],
  needs: 'UNIT',
  records: false,
};

function snapshot(unitId: string, active = true): ContextSnapshot {
  return {
    version: 'context.v1',
    builtAt: new Date().toISOString(),
    household: {
      householdId: uuidv7(),
      provinceCode: '01',
      communeCode: '00004',
      goals: [],
      sensitiveGroups: [],
    },
    farm: null,
    sites: [],
    units: [
      {
        id: unitId,
        siteId: 'site',
        speciesId: 'CROP_CABBAGE_SWEET',
        speciesLabel: 'Cải ngọt',
        catalogStatus: 'VERIFIED',
        variety: null,
        startDate: '2026-12-01',
        status: active ? 'ACTIVE' : 'HARVESTED',
      },
    ],
    events: [],
    carePlan: {
      available: false,
      policyVersion: 'care.not-available.v1',
      activePlan: null,
      upcomingTasks: [],
    },
    weather: { available: false, alerts: [] },
    safety: {
      available: false,
      policyVersion: 'safety.not-available.v1',
      windows: [],
      latestCheck: null,
    },
    refs: [],
    limits: {
      maxSites: 20,
      maxUnits: 20,
      maxEventsPerUnit: 5,
      maxEventsTotal: 20,
      eventWindowDays: 30,
      maxWeatherAlerts: 5,
      maxChars: 12000,
      maxEstimatedTokens: 3000,
      truncated: false,
    },
    size: { chars: 0, estimatedTokens: 0, truncated: false },
  };
}

describeDb('authorizeCall + rate limit integration', () => {
  let rawClient: PrismaClient;
  let prisma: PrismaService;
  const households: string[] = [];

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

  afterEach(async () => {
    if (households.length > 0) {
      await prisma.aiCallLog.deleteMany({
        where: { householdId: { in: households } },
      });
      households.length = 0;
    }
  });

  it('rejects a unit outside the household and an inactive unit', () => {
    const ownUnit = uuidv7();
    const otherUnit = uuidv7();
    expect(
      authorizeCall(UNIT_TOOL, { id: ownUnit }, snapshot(ownUnit)),
    ).toEqual({ allow: true });
    expect(
      authorizeCall(UNIT_TOOL, { id: otherUnit }, snapshot(ownUnit)),
    ).toMatchObject({ allow: false, reason: 'UNKNOWN_UNIT' });
    expect(
      authorizeCall(UNIT_TOOL, { id: ownUnit }, snapshot(ownUnit, false)),
    ).toMatchObject({ allow: false, reason: 'UNKNOWN_UNIT' });
  });

  it('counts a fallback turn once and blocks the 21st turn per household', async () => {
    const hhA = uuidv7();
    const hhB = uuidv7();
    households.push(hhA, hhB);
    const now = new Date('2026-12-23T10:00:00.000Z');
    const row = (householdId: string, requestId: string, useCase: string) => ({
      id: uuidv7(),
      requestId,
      useCase,
      provider: 'test',
      model: 'test',
      status: 'SUCCESS',
      latencyMs: 1,
      householdId,
      createdAt: new Date(now.getTime() - 10_000),
    });
    const rows = Array.from({ length: 19 }, (_, index) => [
      row(hhA, `turn-${index}`, 'assistant.plan'),
      row(hhA, `turn-${index}`, 'capture.intent'),
    ]).flat();
    await prisma.aiCallLog.createMany({ data: rows });
    expect(await isPlanRateLimited(prisma, hhA, now)).toBe(false);
    expect(await isPlanRateLimited(prisma, hhB, now)).toBe(false);
    await prisma.aiCallLog.create({
      data: row(hhA, 'turn-19', 'assistant.plan'),
    });
    expect(await isPlanRateLimited(prisma, hhA, now)).toBe(true);
    expect(await isPlanRateLimited(prisma, hhB, now)).toBe(false);
  });
});
