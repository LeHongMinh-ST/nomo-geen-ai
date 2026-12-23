import { describe, expect, it, vi } from 'vitest';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import type { AssistantTool } from '../../domain/assistant-tools.js';
import { authorizeCall, isPlanRateLimited } from '../authorize-call.js';

const UNIT_TOOL: AssistantTool = {
  name: 'check_harvest_safety',
  kind: 'READ',
  description: 'test',
  args: {} as AssistantTool['args'],
  needs: 'UNIT',
  records: false,
};

const PLAN_TOOL: AssistantTool = {
  name: 'propose_reschedule',
  kind: 'PROPOSE',
  description: 'test',
  args: {} as AssistantTool['args'],
  needs: 'PLAN',
  records: false,
};

function snapshot(overrides: Partial<ContextSnapshot> = {}): ContextSnapshot {
  return {
    version: 'context.v1',
    builtAt: new Date().toISOString(),
    household: {
      householdId: 'hh',
      provinceCode: '01',
      communeCode: '00004',
      goals: [],
      sensitiveGroups: [],
    },
    farm: null,
    sites: [],
    units: [
      {
        id: 'u1',
        siteId: 's1',
        speciesId: 'CROP_CABBAGE_SWEET',
        speciesLabel: 'Cải ngọt',
        catalogStatus: 'VERIFIED',
        variety: null,
        startDate: '2026-12-01',
        status: 'ACTIVE',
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
    ...overrides,
  };
}

describe('authorizeCall', () => {
  it('cho chạy khi luống thuộc hộ và còn hoạt động', () => {
    expect(authorizeCall(UNIT_TOOL, { id: 'u1' }, snapshot())).toEqual({
      allow: true,
    });
  });

  it('từ chối luống hộ khác hoặc đã ngừng', () => {
    expect(authorizeCall(UNIT_TOOL, { id: 'other' }, snapshot())).toEqual({
      allow: false,
      reason: 'UNKNOWN_UNIT',
      ask: 'WHICH_UNIT',
    });
    expect(authorizeCall(UNIT_TOOL, null, snapshot())).toMatchObject({
      allow: false,
      reason: 'UNKNOWN_UNIT',
    });
    const inactive = snapshot();
    const inactiveUnit = inactive.units[0];
    if (inactiveUnit) inactiveUnit.status = 'HARVESTED';
    expect(authorizeCall(UNIT_TOOL, { id: 'u1' }, inactive)).toMatchObject({
      allow: false,
      reason: 'UNKNOWN_UNIT',
    });
  });

  it('dời lịch cần kế hoạch chăm sóc tồn tại', () => {
    expect(authorizeCall(PLAN_TOOL, null, snapshot())).toMatchObject({
      allow: false,
      reason: 'NOT_ALLOWED',
    });
    const withPlan = snapshot();
    withPlan.carePlan.activePlan = {
      id: 'plan',
      unitId: 'u1',
      status: 'ACTIVE',
    };
    expect(authorizeCall(PLAN_TOOL, null, withPlan)).toEqual({ allow: true });
  });
});

describe('isPlanRateLimited', () => {
  const now = new Date('2026-12-23T10:00:00.000Z');

  function prismaWith(rows: Array<{ requestId: string; createdAt: Date }>) {
    return {
      aiCallLog: {
        findMany: vi.fn(async () => rows),
      },
    };
  }

  it('đếm theo requestId để lượt dự phòng không bị tính hai lần', async () => {
    const rows = Array.from({ length: 19 }, (_, index) => ({
      requestId: `r-${index}`,
      createdAt: new Date(now.getTime() - 10_000),
    }));
    rows.push({
      requestId: 'r-0',
      createdAt: new Date(now.getTime() - 5_000),
    });
    expect(await isPlanRateLimited(prismaWith(rows), 'hh', now)).toBe(false);
    rows.push({
      requestId: 'r-19',
      createdAt: new Date(now.getTime() - 1_000),
    });
    expect(await isPlanRateLimited(prismaWith(rows), 'hh', now)).toBe(true);
  });

  it('chặn sau 400 lượt trong 24 giờ', async () => {
    const rows = Array.from({ length: 400 }, (_, index) => ({
      requestId: `d-${index}`,
      createdAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
    }));
    expect(await isPlanRateLimited(prismaWith(rows), 'hh', now)).toBe(true);
  });
});
