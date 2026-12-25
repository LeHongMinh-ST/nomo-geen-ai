import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { createMemoryPrisma } from '../../../../eval/golden/in-memory-prisma.js';
import { PrismaKnowledgeRepository } from '../../infrastructure/prisma-knowledge.repository.js';
import { ReferenceCatalogService } from '../reference-catalog.service.js';

interface DatasetProvince {
  code: string;
  name: string;
  wards: Array<{ code: string; name: string }>;
}

const dataset = JSON.parse(
  readFileSync(
    new URL(
      '../../../../../prisma/seed-data/vn-admin-units.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as DatasetProvince[];

describe('Vietnam two-level admin unit dataset and location resolver', () => {
  let catalog: ReferenceCatalogService;
  let repo: PrismaKnowledgeRepository;

  beforeAll(async () => {
    const memory = createMemoryPrisma();
    repo = new PrismaKnowledgeRepository(memory.prisma);
    catalog = new ReferenceCatalogService(repo);
    await catalog.ensureDefaultCatalog();
  });

  it('ships 34 provinces and 3,321 wards with unique GSO codes', () => {
    expect(dataset).toHaveLength(34);
    const wards = dataset.flatMap((province) =>
      province.wards.map((ward) => ({
        ...ward,
        provinceCode: province.code,
      })),
    );
    expect(wards).toHaveLength(3321);
    expect(new Set(wards.map((ward) => ward.code)).size).toBe(wards.length);
    expect(dataset.some((province) => province.code === '01')).toBe(true);
    expect(dataset.some((province) => province.code === '96')).toBe(true);
  });

  it('seeds the full default catalog with named aliases and coordinates', async () => {
    expect(await repo.countReferenceEntries()).toBeGreaterThanOrEqual(
      34 + 3321,
    );
    const provinces = await repo.listReferenceEntries('PROVINCE', true);
    const communes = await repo.listReferenceEntries('COMMUNE', true);
    expect(provinces).toHaveLength(34);
    expect(communes).toHaveLength(3321);
    const hanoi = provinces.find((entry) => entry.code === '01');
    expect(hanoi).toMatchObject({
      name: 'Thành phố Hà Nội',
      aliases: ['Hà Nội'],
      metadata: { lat: 21.0278, lon: 105.8342 },
    });
    const hcm = provinces.find((entry) => entry.code === '79');
    expect(hcm?.aliases).toEqual(
      expect.arrayContaining(['Hồ Chí Minh', 'TP.HCM', 'TPHCM']),
    );
    const baDinh = communes.find((entry) => entry.code === '00004');
    expect(baDinh).toMatchObject({
      name: 'Phường Ba Đình',
      parentCode: '01',
      aliases: ['Ba Đình'],
      metadata: { lat: 21.034, lon: 105.814 },
    });
    const haiVan = communes.find((entry) => entry.code === '20194');
    expect(haiVan).toMatchObject({ name: 'Phường Hải Vân', parentCode: '48' });
    const haiChau = communes.find((entry) => entry.code === '20242');
    expect(haiChau).toMatchObject({
      name: 'Phường Hải Châu',
      parentCode: '48',
    });
    const binhThuy = communes.find((entry) => entry.code === '31168');
    expect(binhThuy).toMatchObject({
      name: 'Phường Bình Thuỷ',
      parentCode: '92',
    });
    const ninhKieu = communes.find((entry) => entry.code === '31135');
    expect(ninhKieu).toMatchObject({
      name: 'Phường Ninh Kiều',
      parentCode: '92',
    });
    for (const legacyCode of ['00001', '26734']) {
      expect(communes.some((entry) => entry.code === legacyCode)).toBe(false);
    }
  });

  it('validates active province/commune pairs including parent province', async () => {
    expect(await catalog.isLocationPairValid('01', '00004')).toBe(true);
    expect(await catalog.isLocationPairValid(' 79 ', '26743')).toBe(true);
    expect(await catalog.isLocationPairValid('48', '20242')).toBe(true);
    expect(await catalog.isLocationPairValid('48', '20194')).toBe(true);
    expect(await catalog.isLocationPairValid('99', '00004')).toBe(false);
    expect(await catalog.isLocationPairValid('01', '99999')).toBe(false);
    expect(await catalog.isLocationPairValid('01', '26743')).toBe(false);
    expect(await catalog.isLocationPairValid('', '00004')).toBe(false);
  });

  it('resolves full names, accentless text and codes; returns ambiguous/unknown instead of guessing', async () => {
    expect(
      (await catalog.resolveLocationText('Ba Đình, Hà Nội')).match,
    ).toMatchObject({
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(
      (await catalog.resolveLocationText('phuong ba dinh, ha noi')).match,
    ).toMatchObject({
      provinceCode: '01',
      communeCode: '00004',
    });
    for (const query of [
      'Bến Thành, TP.HCM',
      'Bến Thành, TP HCM',
      'Bến Thành, TPHCM',
      'Bến Thành, tp. hcm',
    ]) {
      expect((await catalog.resolveLocationText(query)).match).toMatchObject({
        provinceCode: '79',
        communeCode: '26743',
      });
    }
    for (const query of ['TP.HCM', 'TP HCM', 'TPHCM', 'tp. hcm']) {
      expect(await catalog.resolveProvinceMentions(`Mưa lớn ${query}`)).toEqual(
        [{ provinceCode: '79', provinceName: 'Thành phố Hồ Chí Minh' }],
      );
    }
    expect((await catalog.resolveLocationText('01|00004')).match).toMatchObject(
      {
        provinceCode: '01',
        communeCode: '00004',
      },
    );
    const districtIgnored = await catalog.resolveLocationText(
      'Ba Đình, quận Ba Đình, Hà Nội',
    );
    expect(districtIgnored.match).toMatchObject({
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(Object.keys(districtIgnored.match ?? {}).sort()).toEqual([
      'communeCode',
      'communeName',
      'label',
      'provinceCode',
      'provinceName',
    ]);

    for (const query of ['Uy Nỗ', 'Uy Nỗ, Hà Nội', 'ux no, ha noi']) {
      const unknown = await catalog.resolveLocationText(query);
      expect(unknown.match).toBeNull();
      expect(unknown.candidates).toEqual([]);
    }
    // "gia đình" must not match Phường Gia Định just because accents fold.
    const commonPhrase = await catalog.resolveLocationText(
      'Tôi có vườn rau, gia đình ăn',
    );
    expect(commonPhrase.match).toBeNull();
    expect(commonPhrase.candidates).toEqual([]);

    // Duplicate ward name in the dataset must ask which province.
    const ambiguous = await catalog.resolveLocationText('Tân Thành');
    expect(ambiguous.match).toBeNull();
    expect(ambiguous.ambiguous).toBe(true);
    expect(ambiguous.candidates.length).toBeGreaterThan(1);
    expect(ambiguous.candidates.length).toBeLessThanOrEqual(4);

    // Province-only mentions must not resolve to a same-named ward in it.
    for (const provinceOnly of ['Lào Cai', 'Phú Thọ', 'Quảng Trị']) {
      expect(await catalog.resolveLocationText(provinceOnly)).toEqual({
        match: null,
        candidates: [],
        ambiguous: false,
      });
    }
    for (const query of [
      'Phường Lào Cai, Lào Cai',
      'phuong lao cai, lao cai',
    ]) {
      expect((await catalog.resolveLocationText(query)).match).toMatchObject({
        provinceCode: '15',
        communeCode: '02647',
        label: 'Phường Lào Cai, Tỉnh Lào Cai',
      });
    }
  });

  it('reconciles a partially populated legacy catalog on startup', async () => {
    const memory = createMemoryPrisma();
    memory.seed('referenceEntry', [
      {
        kind: 'COMMUNE',
        code: '00001',
        name: 'Phường Phúc Xá',
        normalizedName: 'phuong phuc xa',
        parentCode: '01',
        aliases: ['Phúc Xá'],
        isGeneric: false,
      },
      {
        kind: 'COMMUNE',
        code: '26734',
        name: 'Phường Bến Thành cũ',
        normalizedName: 'phuong ben thanh cu',
        parentCode: '79',
        aliases: ['Bến Thành'],
        isGeneric: false,
      },
      {
        kind: 'COMMUNE',
        code: '20194',
        name: 'Phường Hải Châu',
        normalizedName: 'phuong hai chau',
        parentCode: '48',
        aliases: ['Hải Châu'],
        isGeneric: false,
        metadata: { lat: 16.047, lon: 108.219 },
      },
    ]);
    const localRepo = new PrismaKnowledgeRepository(memory.prisma);
    const localCatalog = new ReferenceCatalogService(localRepo);
    await localCatalog.ensureDefaultCatalog();

    const provinces = await localRepo.listReferenceEntries('PROVINCE', true);
    const communes = await localRepo.listReferenceEntries('COMMUNE', true);
    expect(provinces).toHaveLength(34);
    expect(communes).toHaveLength(3321);
    expect(
      communes.some(
        (entry) => entry.code === '00001' || entry.code === '26734',
      ),
    ).toBe(false);
    expect(communes.find((entry) => entry.code === '20194')).toMatchObject({
      name: 'Phường Hải Vân',
      parentCode: '48',
    });
    expect(communes.find((entry) => entry.code === '00004')).toMatchObject({
      name: 'Phường Ba Đình',
      parentCode: '01',
    });
  });

  it('resolves weather coordinates from ward metadata with province fallback', async () => {
    expect(await catalog.getLocationCoordinates('01', '00004')).toEqual({
      lat: 21.034,
      lon: 105.814,
    });
    expect(await catalog.getLocationCoordinates('01', '00454')).toEqual({
      lat: 21.0278,
      lon: 105.8342,
    });
    expect(await catalog.getLocationCoordinates('99', '00004')).toBeNull();
  });

  it('suggests a species for a clarification question without auto-filling speech noise', async () => {
    const text = 'Hôm nay tôi vừa trồng một luống rau ngọt';
    expect(await catalog.resolveSpeciesText(text)).toEqual([]);
    const hints = await catalog.suggestSpecies(text);
    expect(hints[0]).toMatchObject({
      speciesId: 'CROP_CABBAGE_SWEET',
      name: 'Cải ngọt',
    });
  });

  it('does not read a date or an amount as a province code', async () => {
    const question = 'Giá heo hôm nay 25/12/2026, mua 25 kg';
    expect(await catalog.resolveProvinceMentions(question)).toEqual([]);
    expect(await catalog.resolveLocationText(question)).toMatchObject({
      match: null,
      ambiguous: false,
    });
    expect(await catalog.resolveLocationText('01|00004')).toMatchObject({
      match: { provinceCode: '01', communeCode: '00004' },
    });
  });
});
