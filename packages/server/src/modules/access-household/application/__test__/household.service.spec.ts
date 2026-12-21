import { describe, expect, it, vi } from 'vitest';
import type {
  AccessRepository,
  HouseholdRecord,
} from '../../domain/household.js';
import { HouseholdService } from '../household.service.js';

const household = {
  id: 'household-1',
  ownerAccountId: 'account-1',
  displayName: 'Nguyễn Thị Lan',
  provinceCode: '01',
  communeCode: '00004',
  textScale: 'normal',
  voiceEnabled: true,
  notifyWeather: true,
  notifyDiagnosis: true,
  notifyCapture: true,
  reminderEnabled: true,
  quietHoursStart: null,
  quietHoursEnd: null,
  goals: [],
  sensitiveGroups: [],
  safetyProfile: null,
  status: 'ACTIVE',
  createdAt: new Date('2026-12-20T00:00:00.000Z'),
  updatedAt: new Date('2026-12-20T00:00:00.000Z'),
} satisfies HouseholdRecord;

function makeService() {
  const repo = {
    findHouseholdById: vi.fn().mockResolvedValue(household),
    updateHouseholdDetails: vi.fn().mockResolvedValue(household),
    updateHouseholdSafetyProfile: vi.fn().mockResolvedValue(household),
  };
  const service = new HouseholdService(repo as unknown as AccessRepository);
  return { repo, service };
}

describe('HouseholdService profile updates', () => {
  it('normalizes canonical goals/sensitiveGroups before writing the household', async () => {
    const { repo, service } = makeService();

    await service.updateHousehold('household-1', {
      kind: 'details',
      patch: {
        goals: [' MARKET_SALE ', 'family_food', 'market_sale'],
        sensitiveGroups: ['Children'],
      },
    });

    expect(repo.updateHouseholdDetails).toHaveBeenCalledWith('household-1', {
      goals: ['market_sale', 'family_food'],
      sensitiveGroups: ['children'],
    });
  });

  it('rejects invalid enum values and unknown fields before touching the repository', async () => {
    const { repo, service } = makeService();

    await expect(
      service.updateHousehold('household-1', {
        kind: 'details',
        patch: { goals: ['organic'] },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_HOUSEHOLD_GOAL' });
    await expect(
      service.updateHousehold('household-1', {
        kind: 'details',
        patch: { sensitiveGroups: ['diabetes'] },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_SENSITIVE_GROUP' });
    await expect(
      service.updateHousehold('household-1', {
        kind: 'details',
        patch: { districtCode: '01001' },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_HOUSEHOLD_PROFILE_FIELD' });

    expect(repo.updateHouseholdDetails).not.toHaveBeenCalled();
  });
});
