import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createMemoryPrisma } from '../../../../eval/golden/in-memory-prisma.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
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

async function makeCatalog() {
  const memory = createMemoryPrisma();
  const base = new PrismaKnowledgeRepository(memory.prisma);
  const repo = {
    listReferenceEntries: base.listReferenceEntries.bind(base),
    countReferenceEntries: base.countReferenceEntries.bind(base),
    upsertReferenceEntry: base.upsertReferenceEntry.bind(base),
  } as unknown as PrismaKnowledgeRepository;
  const catalog = new ReferenceCatalogService(repo);
  const provinces = dataset.filter((item) =>
    ['01', '48', '79', '92'].includes(item.code),
  );
  for (const province of provinces) {
    await repo.upsertReferenceEntry({
      kind: 'PROVINCE',
      code: province.code,
      name: province.name,
      normalizedName: normalizeText(province.name),
      aliases:
        province.code === '79'
          ? ['Hồ Chí Minh', 'TP.HCM', 'TPHCM']
          : [province.name.replace(/^(Thành phố|Tỉnh)\s+/i, '')],
      isGeneric: false,
    });
    for (const ward of province.wards) {
      await repo.upsertReferenceEntry({
        kind: 'COMMUNE',
        code: ward.code,
        name: ward.name,
        normalizedName: normalizeText(ward.name),
        parentCode: province.code,
        aliases: [ward.name.replace(/^(Phường|Xã|Thị trấn)\s+/i, '')],
        isGeneric: false,
      });
    }
  }
  return { catalog, repo };
}

describe('Vietnam two-level admin unit dataset and location resolver', () => {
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

  it('validates active province/commune pairs including parent province', async () => {
    const { catalog } = await makeCatalog();
    expect(await catalog.isLocationPairValid('01', '00004')).toBe(true);
    expect(await catalog.isLocationPairValid(' 79 ', '26743')).toBe(true);
    expect(await catalog.isLocationPairValid('99', '00004')).toBe(false);
    expect(await catalog.isLocationPairValid('01', '99999')).toBe(false);
    expect(await catalog.isLocationPairValid('01', '26743')).toBe(false);
    expect(await catalog.isLocationPairValid('', '00004')).toBe(false);
  });

  it('resolves full names, accentless text and codes; returns ambiguous/unknown instead of guessing', async () => {
    const { catalog } = await makeCatalog();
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
    expect(
      (await catalog.resolveLocationText('Uy Nỗ, Hà Nội')).match,
    ).toBeNull();

    // Duplicate ward name across two provinces must ask which one.
    const { catalog: dupCatalog, repo } = await makeCatalog();
    await repo.upsertReferenceEntry({
      kind: 'COMMUNE',
      code: '90001',
      name: 'Xã Trùng Tên',
      normalizedName: normalizeText('Xã Trùng Tên'),
      parentCode: '01',
      aliases: ['Trùng Tên'],
      isGeneric: false,
    });
    await repo.upsertReferenceEntry({
      kind: 'COMMUNE',
      code: '90002',
      name: 'Xã Trùng Tên',
      normalizedName: normalizeText('Xã Trùng Tên'),
      parentCode: '48',
      aliases: ['Trùng Tên'],
      isGeneric: false,
    });
    const ambiguous = await dupCatalog.resolveLocationText('Trùng Tên');
    expect(ambiguous.match).toBeNull();
    expect(ambiguous.ambiguous).toBe(true);
    expect(ambiguous.candidates).toHaveLength(2);
  });

  it('suggests a species for a clarification question without auto-filling speech noise', async () => {
    const { catalog, repo } = await makeCatalog();
    for (const entry of [
      { code: 'CROP_CABBAGE_SWEET', name: 'Cải ngọt', aliases: ['cải ngọt'] },
      { code: 'CROP_WATER_SPINACH', name: 'Rau muống', aliases: ['rau muống'] },
      { code: 'CROP_TOMATO', name: 'Cà chua', aliases: ['cà chua'] },
    ]) {
      await repo.upsertReferenceEntry({
        kind: 'SPECIES',
        code: entry.code,
        name: entry.name,
        normalizedName: normalizeText(entry.name),
        aliases: entry.aliases,
        isGeneric: false,
      });
    }
    const text = 'Hôm nay tôi vừa trồng một luống rau ngọt';
    expect(await catalog.resolveSpeciesText(text)).toEqual([]);
    const hints = await catalog.suggestSpecies(text);
    expect(hints[0]).toMatchObject({
      speciesId: 'CROP_CABBAGE_SWEET',
      name: 'Cải ngọt',
    });
  });
});
