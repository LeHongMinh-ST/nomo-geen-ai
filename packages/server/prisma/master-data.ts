import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Prisma, PrismaClient, ReferenceKind } from '@prisma/client';
import { SEED_CARE_TEMPLATES } from '../src/modules/care-planning/domain/care-template-seed.js';
import { normalizeText } from '../src/shared/text/text.util.js';

interface MasterReferenceEntry {
  kind: ReferenceKind;
  code: string;
  name: string;
  parentCode?: string | null;
  aliases?: string[];
  isGeneric?: boolean;
  metadata?: Record<string, unknown>;
}

interface AdminUnitProvince {
  code: string;
  name: string;
  wards: Array<{ code: string; name: string }>;
}

interface LocationCoordinates {
  lat: number;
  lon: number;
}

interface LocationCoordinatesFile {
  provinces: Record<string, LocationCoordinates>;
  communes: Record<string, LocationCoordinates>;
}

export interface MasterSeedSummary {
  species: number;
  provinces: number;
  communes: number;
  careTemplates: number;
}

const LEGACY_COMMUNE_CODES = ['00001', '26734'];

const SEED_SPECIES: MasterReferenceEntry[] = [
  {
    kind: 'SPECIES',
    code: 'CROP_CABBAGE_SWEET',
    name: 'Cải ngọt',
    aliases: ['cải ngọt', 'cải xanh', 'cải thìa'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_TOMATO',
    name: 'Cà chua',
    aliases: ['cà chua', 'cà chua bi'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_WATER_SPINACH',
    name: 'Rau muống',
    aliases: ['rau muống', 'rau muống nước'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_CUCUMBER',
    name: 'Dưa leo',
    aliases: ['dưa leo', 'dưa chuột'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_CHILI',
    name: 'Ớt',
    aliases: ['ớt', 'ớt cay'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_GENERIC_LEAFY',
    name: 'Rau cải',
    aliases: ['rau cải', 'rau xanh'],
    isGeneric: true,
  },
];

const UNIT_PREFIX = /^(Thành phố|Tỉnh|Phường|Xã|Thị trấn|Đặc khu)\s+/i;

function provinceAliases(province: AdminUnitProvince): string[] {
  const aliases = [province.name.replace(UNIT_PREFIX, '').trim()];
  if (province.code === '79') aliases.push('TP.HCM', 'TPHCM');
  return [...new Set(aliases.filter(Boolean))];
}

function coordinateMetadata(
  code: string,
  coordinates: LocationCoordinates | undefined,
): Record<string, unknown> | undefined {
  if (!coordinates) return undefined;
  if (!Number.isFinite(coordinates.lat) || !Number.isFinite(coordinates.lon)) {
    throw new Error(`Tọa độ không hợp lệ cho đơn vị hành chính ${code}.`);
  }
  return { lat: coordinates.lat, lon: coordinates.lon };
}

function buildAdminUnitEntries(): {
  provinces: number;
  communes: number;
  entries: MasterReferenceEntry[];
} {
  const provinces = JSON.parse(
    readFileSync(
      new URL('./seed-data/vn-admin-units.json', import.meta.url),
      'utf8',
    ),
  ) as AdminUnitProvince[];
  const coordinates = JSON.parse(
    readFileSync(
      new URL('./seed-data/vn-location-coordinates.json', import.meta.url),
      'utf8',
    ),
  ) as LocationCoordinatesFile;
  const entries: MasterReferenceEntry[] = [];
  let communeCount = 0;
  for (const province of provinces) {
    const provinceCoordinates = coordinates.provinces[province.code];
    if (!provinceCoordinates) {
      throw new Error(
        `Thiếu tọa độ tỉnh/thành ${province.code} (${province.name}).`,
      );
    }
    entries.push({
      kind: 'PROVINCE',
      code: province.code,
      name: province.name,
      aliases: provinceAliases(province),
      metadata: coordinateMetadata(province.code, provinceCoordinates),
    });
    for (const ward of province.wards) {
      communeCount += 1;
      entries.push({
        kind: 'COMMUNE',
        code: ward.code,
        name: ward.name,
        parentCode: province.code,
        aliases: [ward.name.replace(UNIT_PREFIX, '').trim()].filter(Boolean),
        metadata: coordinateMetadata(
          ward.code,
          coordinates.communes[ward.code],
        ),
      });
    }
  }
  return { provinces: provinces.length, communes: communeCount, entries };
}

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function referenceUpsert(entry: MasterReferenceEntry) {
  const metadata = entry.metadata ? json(entry.metadata) : undefined;
  return {
    where: { code: entry.code },
    create: {
      id: randomUUID(),
      kind: entry.kind,
      code: entry.code,
      name: entry.name,
      normalizedName: normalizeText(entry.name),
      parentCode: entry.parentCode ?? null,
      aliases: json(entry.aliases ?? []),
      isGeneric: entry.isGeneric ?? false,
      metadata,
    },
    update: {
      kind: entry.kind,
      name: entry.name,
      normalizedName: normalizeText(entry.name),
      parentCode: entry.parentCode ?? null,
      aliases: json(entry.aliases ?? []),
      isGeneric: entry.isGeneric ?? false,
      ...(metadata !== undefined ? { metadata } : {}),
      status: 'ACTIVE',
    },
  } satisfies Prisma.ReferenceEntryUpsertArgs;
}

async function seedAdminUnits(
  prisma: PrismaClient,
): Promise<{ provinces: number; communes: number }> {
  const { provinces, communes, entries } = buildAdminUnitEntries();
  for (let index = 0; index < entries.length; index += 150) {
    const chunk = entries.slice(index, index + 150);
    await prisma.$transaction(
      chunk.map((entry) =>
        prisma.referenceEntry.upsert(referenceUpsert(entry)),
      ),
    );
  }
  await prisma.referenceEntry.deleteMany({
    where: { kind: 'COMMUNE', code: { in: LEGACY_COMMUNE_CODES } },
  });
  return { provinces, communes };
}

async function seedSpecies(prisma: PrismaClient): Promise<number> {
  for (const entry of SEED_SPECIES) {
    await prisma.referenceEntry.upsert(referenceUpsert(entry));
  }
  return SEED_SPECIES.length;
}

async function resolveApprover(
  prisma: PrismaClient,
  approvedBy: string | null | undefined,
): Promise<string | null> {
  if (approvedBy) return approvedBy;
  const account = await prisma.account.findFirst({
    where: { role: { in: ['EDITOR', 'ADMIN'] }, status: 'ACTIVE' },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return account?.id ?? null;
}

async function seedCareTemplates(
  prisma: PrismaClient,
  approverId: string | null,
): Promise<number> {
  for (const template of SEED_CARE_TEMPLATES) {
    await prisma.careTemplate.upsert({
      where: { id: template.id },
      create: {
        id: template.id,
        code: template.code,
        name: template.name,
        status: template.status,
        version: template.version,
        scope: json(template.scope),
        stages: json(template.stages),
        approvedBy: approverId,
        approvedAt: new Date(),
      },
      update: {
        name: template.name,
        status: template.status,
        version: template.version,
        scope: json(template.scope),
        stages: json(template.stages),
        ...(approverId ? { approvedBy: approverId } : {}),
      },
    });
  }
  return SEED_CARE_TEMPLATES.length;
}

/** Seed initial master data: administrative units, species and care templates. */
export async function seedMasterData(
  prisma: PrismaClient,
  options: { approvedBy?: string | null } = {},
): Promise<MasterSeedSummary> {
  const species = await seedSpecies(prisma);
  const { provinces, communes } = await seedAdminUnits(prisma);
  const approverId = await resolveApprover(prisma, options.approvedBy);
  const careTemplates = await seedCareTemplates(prisma, approverId);
  return { species, provinces, communes, careTemplates };
}
