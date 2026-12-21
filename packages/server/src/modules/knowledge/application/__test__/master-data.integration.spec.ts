import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedMasterData } from '../../../../../prisma/master-data.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import { buildAdminUnitReferenceEntries } from '../../domain/admin-unit-catalog.js';
import { PrismaKnowledgeRepository } from '../../infrastructure/prisma-knowledge.repository.js';
import { ReferenceCatalogService } from '../reference-catalog.service.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

describeDb('Master data admin unit seed integration', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('seeds 34 provinces and 3,321 communes twice without duplicating or changing codes', async () => {
    const seed = buildAdminUnitReferenceEntries();
    expect(seed.provinces).toBe(34);
    expect(seed.communes).toBe(3321);
    const datasetCodes = seed.entries.map((entry) => entry.code);

    // Legacy demo codes must be removed by the seed instead of surviving.
    for (const code of ['00001', '26734']) {
      await prisma.referenceEntry.upsert({
        where: { code },
        create: {
          id: uuidv7(),
          kind: 'COMMUNE',
          code,
          name: 'Legacy demo commune',
          normalizedName: 'legacy demo commune',
          parentCode: '01',
          aliases: [],
          isGeneric: false,
        },
        update: {},
      });
    }

    const first = await seedMasterData(prisma);
    expect(first.provinces).toBe(34);
    expect(first.communes).toBe(3321);

    const seededRows = () =>
      prisma.referenceEntry.findMany({
        where: { code: { in: datasetCodes } },
        orderBy: { code: 'asc' },
        select: {
          id: true,
          kind: true,
          code: true,
          name: true,
          parentCode: true,
          aliases: true,
          metadata: true,
          status: true,
        },
      });
    const afterFirst = await seededRows();
    expect(afterFirst).toHaveLength(34 + 3321);
    expect(
      afterFirst.filter((entry) => entry.kind === 'PROVINCE'),
    ).toHaveLength(34);
    expect(afterFirst.filter((entry) => entry.kind === 'COMMUNE')).toHaveLength(
      3321,
    );
    expect(afterFirst.find((entry) => entry.code === '00004')).toMatchObject({
      kind: 'COMMUNE',
      name: 'Phường Ba Đình',
      parentCode: '01',
      aliases: ['Ba Đình'],
      metadata: { lat: 21.034, lon: 105.814 },
    });
    expect(afterFirst.find((entry) => entry.code === '20194')).toMatchObject({
      name: 'Phường Hải Vân',
      parentCode: '48',
    });
    expect(afterFirst.find((entry) => entry.code === '20242')).toMatchObject({
      name: 'Phường Hải Châu',
      parentCode: '48',
    });
    expect(afterFirst.find((entry) => entry.code === '31168')).toMatchObject({
      name: 'Phường Bình Thuỷ',
      parentCode: '92',
    });
    expect(afterFirst.find((entry) => entry.code === '31135')).toMatchObject({
      name: 'Phường Ninh Kiều',
      parentCode: '92',
    });
    expect(
      await prisma.referenceEntry.count({
        where: { code: { in: ['00001', '26734'] } },
      }),
    ).toBe(0);

    const second = await seedMasterData(prisma);
    expect(second).toEqual(first);
    const afterSecond = await seededRows();
    expect(afterSecond).toEqual(afterFirst);
    expect(new Set(afterSecond.map((entry) => entry.code)).size).toBe(
      34 + 3321,
    );

    const catalog = new ReferenceCatalogService(
      new PrismaKnowledgeRepository(prisma as never),
    );
    expect(await catalog.isLocationPairValid('01', '00004')).toBe(true);
    expect(await catalog.isLocationPairValid('79', '26743')).toBe(true);
    expect(await catalog.isLocationPairValid('01', '26743')).toBe(false);
    expect(await catalog.isLocationPairValid('01', '00001')).toBe(false);
    expect(await catalog.getLocationCoordinates('01', '00004')).toEqual({
      lat: 21.034,
      lon: 105.814,
    });
    expect(await catalog.getLocationCoordinates('01', '00454')).toEqual({
      lat: 21.0278,
      lon: 105.8342,
    });
    expect(
      (await catalog.resolveLocationText('Bến Thành, TP.HCM')).match,
    ).toMatchObject({ provinceCode: '79', communeCode: '26743' });
    for (const provinceOnly of ['Lào Cai', 'Phú Thọ', 'Quảng Trị']) {
      expect(await catalog.resolveLocationText(provinceOnly)).toEqual({
        match: null,
        candidates: [],
        ambiguous: false,
      });
    }
    expect(
      (await catalog.resolveLocationText('Phường Lào Cai, Lào Cai')).match,
    ).toMatchObject({
      provinceCode: '15',
      communeCode: '02647',
    });
    const unknown = await catalog.resolveLocationText('Uy Nỗ, Hà Nội');
    expect(unknown.match).toBeNull();
    expect(unknown.candidates).toEqual([]);

    // Startup reconciliation repairs stale rows and removes legacy codes.
    await prisma.referenceEntry.update({
      where: { code: '20194' },
      data: { name: 'Phường Hải Châu cũ' },
    });
    await prisma.referenceEntry.create({
      data: {
        id: uuidv7(),
        kind: 'COMMUNE',
        code: '00001',
        name: 'Legacy commune',
        normalizedName: 'legacy commune',
        parentCode: '01',
        aliases: [],
        isGeneric: false,
      },
    });
    await catalog.ensureDefaultCatalog();
    expect(
      await prisma.referenceEntry.findUnique({ where: { code: '20194' } }),
    ).toMatchObject({ name: 'Phường Hải Vân', status: 'ACTIVE' });
    expect(
      await prisma.referenceEntry.count({ where: { code: '00001' } }),
    ).toBe(0);
  }, 20_000);
});
