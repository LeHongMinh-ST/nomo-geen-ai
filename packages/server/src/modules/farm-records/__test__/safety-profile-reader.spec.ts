import { describe, expect, it, vi } from 'vitest';
import { PrismaFarmRecordsRepository } from '../infrastructure/prisma-farm-records.repository.js';

function repoWithHousehold(household: {
  safetyProfile: unknown;
  sensitiveGroups?: string[];
  goals?: string[];
}) {
  const prisma = {
    farm: { findFirst: vi.fn().mockResolvedValue(null) },
    household: { findUnique: vi.fn().mockResolvedValue(household) },
    site: { findMany: vi.fn().mockResolvedValue([]) },
    eventLog: { findMany: vi.fn().mockResolvedValue([]) },
  };
  return new PrismaFarmRecordsRepository(prisma as never);
}

describe('FarmRecords safety profile reader', () => {
  it('reads canonical Household.sensitiveGroups as the source of truth over legacy safetyProfile.groups', async () => {
    const repo = repoWithHousehold({
      safetyProfile: { groups: ['elderly'], note: 'legacy payload' },
      sensitiveGroups: ['children', 'pregnant'],
      goals: ['market_sale'],
    });

    const profile = await repo.getProfile('household-1');

    expect(profile.safety.profile).toEqual({
      groups: ['children', 'pregnant'],
      note: 'legacy payload',
    });
    expect(repo).toBeTruthy();
  });

  it('omits legacy groups when the canonical column is empty', async () => {
    const repo = repoWithHousehold({
      safetyProfile: { groups: ['elderly'] },
      sensitiveGroups: [],
      goals: [],
    });

    const profile = await repo.getProfile('household-1');

    expect(profile.safety.profile).toBeNull();
  });
});
