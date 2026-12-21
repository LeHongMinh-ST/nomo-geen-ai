import { describe, expect, it, vi } from 'vitest';
import { FarmRecordsService } from '../farm-records.service.js';

describe('FarmRecordsService.getProfile aggregate', () => {
  it('returns real ACTIVE plans and safety windows instead of placeholders', async () => {
    const profile = {
      farm: null,
      sites: [],
      care: [],
      plan: { available: false, items: [] },
      safety: {
        available: false,
        profile: { groups: ['children'] },
        items: [],
      },
    };
    const health = { available: true, summary: {}, cases: [] };
    const activePlan = { id: 'plan-1', status: 'ACTIVE', tasks: [] };
    const donePlan = { id: 'plan-old', status: 'COMPLETED', tasks: [] };
    const windows = [{ windowId: 'win-1', unitId: 'unit-1', status: 'ACTIVE' }];
    const safetyStatus = {
      verdict: 'A',
      dataCompleteness: 100,
      reasonCodes: [],
      windows,
      warnings: [],
      evidenceRefs: [],
      policyVersion: 'safety.v1',
      rulePackVersion: 'rules.v1',
    };
    const repo = {
      getProfile: vi.fn().mockResolvedValue(profile),
    };
    const diagnosisHealth = {
      getHouseholdHealth: vi.fn().mockResolvedValue(health),
    };
    const carePlanning = {
      listPlans: vi.fn().mockResolvedValue({ items: [activePlan, donePlan] }),
    };
    const safety = {
      getStatus: vi.fn().mockResolvedValue(safetyStatus),
    };
    const service = new FarmRecordsService(
      repo as never,
      diagnosisHealth as never,
      carePlanning as never,
      safety as never,
    );

    const result = await service.getProfile('household-1');

    expect(carePlanning.listPlans).toHaveBeenCalledWith('household-1');
    expect(safety.getStatus).toHaveBeenCalledWith(
      { householdId: 'household-1' },
      {},
    );
    expect(result.plan).toEqual({ available: true, items: [activePlan] });
    expect(result.safety).toEqual({
      available: true,
      profile: { groups: ['children'] },
      status: safetyStatus,
      items: windows,
    });
    expect(result.health).toEqual(health);
    expect(result.farm).toBeNull();
  });
});
