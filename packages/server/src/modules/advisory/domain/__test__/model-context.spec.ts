import { describe, expect, it } from 'vitest';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import { modelContext } from '../model-context.js';

const FORBIDDEN = 'MARKER_FORBIDDEN';

const SNAPSHOT: ContextSnapshot = {
  version: 'context.v1',
  builtAt: '2026-12-23T00:00:00.000Z',
  household: {
    householdId: `hh-${FORBIDDEN}`,
    displayName: `Họ Tên ${FORBIDDEN}`,
    provinceCode: `01-${FORBIDDEN}`,
    communeCode: `00004-${FORBIDDEN}`,
    goals: ['family_food'],
    sensitiveGroups: [`tre-nho-${FORBIDDEN}`],
  },
  farm: {
    id: `farm-${FORBIDDEN}`,
    displayName: `Vườn ${FORBIDDEN}`,
    type: 'GARDEN',
    status: 'ACTIVE',
    isDefault: true,
    provinceCode: '01',
    communeCode: '00004',
    areaM2: 100,
    purpose: 'family_food',
    soilType: 'đất thịt',
    profileVersion: 1,
  },
  sites: [
    {
      id: `site-${FORBIDDEN}`,
      farmId: `farm-${FORBIDDEN}`,
      name: 'Luống 1',
      type: 'LUONG',
      areaM2: 20,
      status: 'ACTIVE',
    },
  ],
  units: [
    {
      id: `unit-${FORBIDDEN}`,
      siteId: `site-${FORBIDDEN}`,
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
      catalogStatus: 'VERIFIED',
      variety: null,
      startDate: '2026-12-01',
      status: 'ACTIVE',
    },
  ],
  events: [
    {
      id: `event-${FORBIDDEN}`,
      unitId: `unit-${FORBIDDEN}`,
      siteId: `site-${FORBIDDEN}`,
      eventType: 'watering',
      occurredAt: '2026-12-22T00:00:00.000Z',
      timePrecision: 'DAY',
      source: 'MANUAL',
      note: `ghi chú ${FORBIDDEN}`,
    },
  ],
  carePlan: {
    available: true,
    policyVersion: 'care.v1',
    activePlan: {
      id: `plan-${FORBIDDEN}`,
      unitId: `unit-${FORBIDDEN}`,
      status: 'ACTIVE',
    },
    upcomingTasks: [
      {
        id: `task-${FORBIDDEN}`,
        planId: `plan-${FORBIDDEN}`,
        unitId: `unit-${FORBIDDEN}`,
        title: 'Tưới nước',
        dueDate: '2026-12-24',
        status: 'PENDING',
      },
    ],
  },
  weather: {
    available: true,
    alerts: [
      {
        id: `alert-${FORBIDDEN}`,
        type: 'RAIN',
        severity: 'HIGH',
        title: 'Mưa lớn',
        validUntil: '2026-12-24T00:00:00.000Z',
      },
    ],
  },
  safety: {
    available: true,
    policyVersion: 'safety.v1',
    windows: [
      {
        id: `window-${FORBIDDEN}`,
        unitId: `unit-${FORBIDDEN}`,
        safeFrom: '2026-12-30T00:00:00.000Z',
        status: 'ACTIVE',
      },
    ],
    latestCheck: null,
  },
  refs: [{ type: 'HOUSEHOLD', id: `hh-${FORBIDDEN}` }],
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

describe('modelContext', () => {
  it('chỉ gửi các trường nông nghiệp được phép', () => {
    const context = modelContext(SNAPSHOT);
    const json = JSON.stringify(context);
    expect(json).not.toContain(FORBIDDEN);
    expect(json).not.toContain('displayName');
    expect(json).not.toContain('sensitiveGroups');
    expect(json).not.toContain('householdId');
    expect(json).not.toContain('"id"');
    expect(context).toMatchObject({
      farm: { areaM2: 100, soilType: 'đất thịt' },
      units: [{ name: 'Cải ngọt', siteName: 'Luống 1' }],
      upcomingTasks: [{ title: 'Tưới nước', unitName: 'Cải ngọt - Luống 1' }],
    });
  });
});
