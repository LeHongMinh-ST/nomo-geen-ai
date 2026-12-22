import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../shared/database/prisma.service.js';
import { CropRouterService } from '../crop-router.service.js';

function makeRouter(
  units: Array<{
    speciesId: string | null;
    domain: 'CROP' | 'LIVESTOCK' | 'AQUA';
  }> = [],
) {
  const findMany = vi.fn().mockResolvedValue(units);
  const prisma = {
    productionUnit: { findMany },
  } as unknown as PrismaService;
  return { router: new CropRouterService(prisma), findMany };
}

describe('CropRouterService', () => {
  it('prefers explicit species then unit species without querying household units', async () => {
    const { router, findMany } = makeRouter();

    await expect(
      router.resolve({
        householdId: 'household-1',
        requestedSpeciesId: 'CROP_TOMATO',
        requestedDomain: 'CROP',
      }),
    ).resolves.toEqual({
      speciesId: 'CROP_TOMATO',
      source: 'REQUEST',
      domain: 'CROP',
    });

    await expect(
      router.resolve({
        householdId: 'household-1',
        unitId: 'unit-1',
        unitDomain: 'CROP',
        unitSpeciesId: 'CROP_CABBAGE_SWEET',
      }),
    ).resolves.toEqual({
      speciesId: 'CROP_CABBAGE_SWEET',
      source: 'UNIT',
      domain: 'CROP',
    });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('uses compatible conversation context but ignores a conflicting species', async () => {
    const { router } = makeRouter();

    await expect(
      router.resolve({
        householdId: 'household-1',
        requestedDomain: 'CROP',
        conversationContext: { speciesId: 'CROP_RICE' },
      }),
    ).resolves.toEqual({
      speciesId: 'CROP_RICE',
      source: 'CONVERSATION',
      domain: 'CROP',
    });

    await expect(
      router.resolve({
        householdId: 'household-1',
        requestedDomain: 'CROP',
        conversationContext: { speciesId: 'LIVESTOCK_CHICKEN' },
      }),
    ).resolves.toEqual({
      speciesId: null,
      source: 'UNRESOLVED',
      domain: 'CROP',
    });
  });

  it('infers species and domain only when active household units agree', async () => {
    const { router, findMany } = makeRouter([
      { speciesId: 'CROP_RICE', domain: 'CROP' },
      { speciesId: 'CROP_RICE', domain: 'CROP' },
    ]);

    await expect(
      router.resolve({ householdId: 'household-1' }),
    ).resolves.toEqual({
      speciesId: 'CROP_RICE',
      source: 'HOUSEHOLD',
      domain: 'CROP',
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'ACTIVE',
          site: { farm: { householdId: 'household-1' } },
        },
      }),
    );
  });

  it('stays unresolved for ambiguous or unverified household units', async () => {
    const ambiguous = makeRouter([
      { speciesId: 'CROP_RICE', domain: 'CROP' },
      { speciesId: 'CROP_TOMATO', domain: 'CROP' },
    ]);
    await expect(
      ambiguous.router.resolve({ householdId: 'household-1' }),
    ).resolves.toEqual({
      speciesId: null,
      source: 'UNRESOLVED',
      domain: 'CROP',
    });

    const unverified = makeRouter([
      { speciesId: 'CROP_RICE', domain: 'CROP' },
      { speciesId: null, domain: 'CROP' },
    ]);
    await expect(
      unverified.router.resolve({ householdId: 'household-1' }),
    ).resolves.toEqual({
      speciesId: null,
      source: 'UNRESOLVED',
      domain: 'CROP',
    });
  });

  it('does not borrow household species for a selected unit without species', async () => {
    const { router, findMany } = makeRouter([
      { speciesId: 'CROP_RICE', domain: 'CROP' },
    ]);

    await expect(
      router.resolve({
        householdId: 'household-1',
        unitId: 'unit-unverified',
        unitDomain: 'CROP',
      }),
    ).resolves.toEqual({
      speciesId: null,
      source: 'UNRESOLVED',
      domain: 'CROP',
    });
    expect(findMany).not.toHaveBeenCalled();
  });
});
