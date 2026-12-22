import { describe, expect, it } from 'vitest';
import { FarmRecordsService } from '../farm-records.service.js';

function createService(
  planContext: Record<string, unknown> | null,
  safetyState: Record<string, unknown> | null,
) {
  return new FarmRecordsService(
    {
      getProfile: async () => ({
        farm: null,
        sites: [],
        care: [],
        safety: { profile: null },
      }),
      listHarvestEvents: async () => [],
    } as never,
    {
      getHouseholdHealth: async () => ({
        available: true,
        summary: {},
        cases: [],
      }),
    } as never,
    {
      getActivePlanContext: async () => planContext,
    } as never,
    {
      getLatestSafetyState: async () => safetyState,
    } as never,
  );
}

describe('FarmRecordsService.getProfile aggregate availability', () => {
  it('respects unavailable plan/safety services instead of forcing available=true', async () => {
    const result = await createService(
      { available: false, activePlan: null, upcomingTasks: [] },
      { available: false, windows: [], latestCheck: null },
    ).getProfile('household-1');

    expect(result.plan).toEqual({
      available: false,
      items: [],
      activePlan: null,
      activePlans: [],
      tasks: [],
    });
    expect(result.safety).toMatchObject({
      available: false,
      profile: null,
      items: [],
      windows: [],
      latestCheck: null,
    });
  });

  it('keeps available=true with empty blocks when modules are available', async () => {
    const result = await createService(
      { available: true, activePlan: null, upcomingTasks: [] },
      { available: true, windows: [], latestCheck: null, disclaimer: 'note' },
    ).getProfile('household-1');

    expect(result.plan).toMatchObject({
      available: true,
      activePlan: null,
      tasks: [],
      items: [],
    });
    expect(result.safety).toMatchObject({
      available: true,
      profile: null,
      windows: [],
      latestCheck: null,
    });
  });
});
