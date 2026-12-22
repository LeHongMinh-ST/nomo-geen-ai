import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import { expect } from 'vitest';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
  toVietnamDateString,
} from '../../../../shared/time/vietnam-time.js';

export interface TestHousehold {
  token: string;
  accountId: string;
  householdId: string;
  headers: Record<string, string>;
}

export interface TestUnit {
  farmId: string;
  siteId: string;
  unitId: string;
  speciesId: string;
  speciesLabel: string;
  domain: 'CROP' | 'LIVESTOCK' | 'AQUA';
}

interface FixtureRefs {
  app: NestFastifyApplication;
  prisma: PrismaClient;
  runId: string;
  households: TestHousehold[];
  createdFarmIds: string[];
  createdSiteIds: string[];
  createdUnitIds: string[];
  createdCarePlanIds: string[];
  now: Date;
}

export class SafetyIntegrationFixtures {
  constructor(private readonly refs: FixtureRefs) {}

  async registerHousehold(label: string): Promise<TestHousehold> {
    const { app, households, runId } = this.refs;
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        loginIdentifier: `safety-${runId}-${label}-${uuidv7()}@example.local`,
        password: 'MatKhau123',
        displayName: `Hộ test ${label}`,
        provinceCode: '01',
        communeCode: '00004',
      },
    });
    expect(response.statusCode).toBe(201);
    const body = response.json() as {
      accessToken: string;
      account: { accountId: string };
      household: { householdId: string };
    };
    const household: TestHousehold = {
      token: body.accessToken,
      accountId: body.account.accountId,
      householdId: body.household.householdId,
      headers: { authorization: `Bearer ${body.accessToken}` },
    };
    households.push(household);
    return household;
  }

  async createUnit(
    household: TestHousehold,
    options: {
      speciesId?: string;
      speciesLabel?: string;
      domain?: 'CROP' | 'LIVESTOCK' | 'AQUA';
      siteName?: string;
    } = {},
  ): Promise<TestUnit> {
    const { prisma, runId, createdFarmIds, createdSiteIds, createdUnitIds } =
      this.refs;
    const farm = await prisma.farm.create({
      data: {
        id: uuidv7(),
        householdId: household.householdId,
        displayName: `Farm ${runId}`,
        provinceCode: '01',
        communeCode: '00004',
        isDefault: true,
      },
    });
    createdFarmIds.push(farm.id);
    const site = await prisma.site.create({
      data: {
        id: uuidv7(),
        farmId: farm.id,
        type: options.domain === 'AQUA' ? 'AO' : 'LUONG',
        name: options.siteName ?? `Khu ${runId}`,
      },
    });
    createdSiteIds.push(site.id);
    const speciesLabel = options.speciesLabel ?? 'Dưa leo';
    const unit = await prisma.productionUnit.create({
      data: {
        id: uuidv7(),
        siteId: site.id,
        domain: options.domain ?? 'CROP',
        speciesId: options.speciesId ?? 'CROP_CUCUMBER',
        speciesLabel,
        catalogStatus: 'VERIFIED',
        startDate: this.refs.now,
      },
    });
    createdUnitIds.push(unit.id);
    return {
      farmId: farm.id,
      siteId: site.id,
      unitId: unit.id,
      speciesId: options.speciesId ?? 'CROP_CUCUMBER',
      speciesLabel,
      domain: options.domain ?? 'CROP',
    };
  }

  async postCheck(household: TestHousehold, payload: Record<string, unknown>) {
    return this.refs.app.inject({
      method: 'POST',
      url: '/api/v1/safety/checks',
      headers: household.headers,
      payload,
    });
  }

  async createCareTask(
    household: TestHousehold,
    unit: TestUnit,
    taskType: string,
    options: { status?: 'PENDING' | 'SKIPPED' | 'OVERDUE' } = {},
  ) {
    const { prisma, createdCarePlanIds } = this.refs;
    let plan = await prisma.carePlan.findFirst({
      where: {
        householdId: household.householdId,
        unitId: unit.unitId,
        status: 'ACTIVE',
      },
    });
    if (!plan) {
      plan = await prisma.carePlan.create({
        data: {
          id: uuidv7(),
          householdId: household.householdId,
          unitId: unit.unitId,
          templateId: uuidv7(),
          templateVersion: 1,
          status: 'ACTIVE',
          startDate: dateStringToUtcDate(
            addDaysToDateString(toVietnamDateString(this.refs.now), -1),
          ),
          confirmedAt: this.refs.now,
        },
      });
      createdCarePlanIds.push(plan.id);
    }
    return prisma.careTask.create({
      data: {
        id: uuidv7(),
        planId: plan.id,
        unitId: unit.unitId,
        title: `Việc ${taskType}`,
        taskType,
        dueDate: dateStringToUtcDate(toVietnamDateString(this.refs.now)),
        status: options.status ?? 'PENDING',
        safetyRequired: true,
      },
    });
  }

  async createApplicationDraft(
    household: TestHousehold,
    unit: TestUnit,
    text: string,
    patch: Record<string, unknown>,
  ) {
    const { app, prisma } = this.refs;
    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/capture/sessions',
      headers: household.headers,
      payload: { unitId: unit.unitId },
    });
    expect(sessionResponse.statusCode).toBe(201);
    const sessionId = sessionResponse.json().sessionId as string;
    const turnResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/turns`,
      headers: household.headers,
      payload: { text },
    });
    expect(turnResponse.statusCode).toBe(201);
    const turnBody = turnResponse.json();
    expect(turnBody.state).toBe('CONFIRMING');
    const drafts = await prisma.entityDraft.findMany({
      where: { sessionId, entityType: 'EVENT_LOG' },
    });
    expect(drafts.length).toBeGreaterThan(0);
    for (const draft of drafts) {
      const payload = {
        ...(draft.payload as Record<string, unknown>),
        ...patch,
      };
      await prisma.entityDraft.update({
        where: { id: draft.id },
        data: { payload: payload as Prisma.InputJsonValue },
      });
    }
    return { sessionId, draftVersion: turnBody.draftVersion as number };
  }
}
