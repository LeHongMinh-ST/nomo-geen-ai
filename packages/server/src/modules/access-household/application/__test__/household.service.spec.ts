import { describe, expect, it, vi } from 'vitest';
import type {
  AccessRepository,
  HouseholdRecord,
} from '../../domain/household.js';
import { HouseholdService } from '../household.service.js';

const ownerActor = {
  accountId: 'account-1',
  householdId: 'household-1',
  role: 'USER' as const,
  sessionId: 'session-1',
};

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
    listConsents: vi.fn().mockResolvedValue([]),
    updateHouseholdProfile: vi.fn().mockResolvedValue(household),
    updateHouseholdLocation: vi.fn().mockResolvedValue(household),
    updateHouseholdDetails: vi.fn().mockResolvedValue(household),
    updateHouseholdSafetyProfile: vi.fn().mockResolvedValue(household),
  };
  const service = new HouseholdService(repo as unknown as AccessRepository);
  return { repo, service };
}

describe('HouseholdService profile updates', () => {
  it('returns sensitive household profile only to the owner account', async () => {
    const { service } = makeService();
    const own = await service.getHouseholdForActor(ownerActor);
    expect(own.household.id).toBe('household-1');
    expect(own.household.sensitiveGroups).toEqual([]);

    await expect(
      service.getHouseholdForActor({ ...ownerActor, accountId: 'account-2' }),
    ).rejects.toMatchObject({ code: 'HOUSEHOLD_FORBIDDEN', httpStatus: 403 });
  });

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

  it('keeps legacy profile/location PATCH validation aligned with capture', async () => {
    const { repo, service } = makeService();

    await service.updateHousehold('household-1', {
      kind: 'profile',
      displayName: '  Nguyễn Thị Lan  ',
    });
    expect(repo.updateHouseholdProfile).toHaveBeenCalledWith(
      'household-1',
      'Nguyễn Thị Lan',
    );

    await service.updateHousehold('household-1', {
      kind: 'location',
      provinceCode: ' 01 ',
      communeCode: ' 00004 ',
    });
    expect(repo.updateHouseholdLocation).toHaveBeenCalledWith(
      'household-1',
      '01',
      '00004',
    );

    await expect(
      service.updateHousehold('household-1', {
        kind: 'profile',
        displayName: '   ',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_DISPLAY_NAME' });
    await expect(
      service.updateHousehold('household-1', {
        kind: 'location',
        provinceCode: '01',
        communeCode: 'x',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_LOCATION' });
  });

  it('validates legacy safety-profile groups through shared rules and syncs sensitiveGroups', async () => {
    const { repo, service } = makeService();

    await service.updateHousehold('household-1', {
      kind: 'safety-profile',
      safetyProfile: { groups: ['Children', 'elderly', 'children'], note: 'x' },
    });
    expect(repo.updateHouseholdSafetyProfile).toHaveBeenCalledWith(
      'household-1',
      {
        safetyProfile: {
          groups: ['children', 'elderly'],
          note: 'x',
        },
        sensitiveGroups: ['children', 'elderly'],
      },
    );

    await service.updateHousehold('household-1', {
      kind: 'safety-profile',
      safetyProfile: { note: 'no groups key' },
    });
    expect(repo.updateHouseholdSafetyProfile).toHaveBeenLastCalledWith(
      'household-1',
      { safetyProfile: { note: 'no groups key' } },
    );

    await service.updateHousehold('household-1', {
      kind: 'safety-profile',
      safetyProfile: null,
    });
    expect(repo.updateHouseholdSafetyProfile).toHaveBeenLastCalledWith(
      'household-1',
      { safetyProfile: null, sensitiveGroups: [] },
    );

    await expect(
      service.updateHousehold('household-1', {
        kind: 'safety-profile',
        safetyProfile: { groups: ['diabetes'] },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_SENSITIVE_GROUP' });
  });
});
