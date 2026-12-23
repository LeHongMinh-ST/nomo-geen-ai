import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient, ReferenceKind } from '@prisma/client';
import {
  RETIRED_CARE_TEMPLATE_IDS,
  SEED_CARE_TEMPLATES,
} from '../src/modules/care-planning/domain/care-template-seed.js';
import {
  buildAdminUnitReferenceEntries,
  LEGACY_ADMIN_UNIT_CODES,
} from '../src/modules/knowledge/domain/admin-unit-catalog.js';
import { SPECIES_SEED } from '../src/modules/knowledge/domain/species-catalog.js';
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

export interface MasterSeedSummary {
  species: number;
  provinces: number;
  communes: number;
  careTemplates: number;
}

const SEED_SPECIES: MasterReferenceEntry[] = SPECIES_SEED.map((entry) => ({
  kind: 'SPECIES' as const,
  code: entry.code,
  name: entry.name,
  aliases: entry.aliases,
  isGeneric: entry.isGeneric ?? false,
  metadata: { domain: entry.domain },
}));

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
  const { provinces, communes, entries } = buildAdminUnitReferenceEntries();
  for (let index = 0; index < entries.length; index += 150) {
    const chunk = entries.slice(index, index + 150);
    await prisma.$transaction(
      chunk.map((entry) =>
        prisma.referenceEntry.upsert(referenceUpsert(entry)),
      ),
    );
  }
  await prisma.referenceEntry.deleteMany({
    where: {
      kind: 'COMMUNE',
      code: { in: [...LEGACY_ADMIN_UNIT_CODES] },
    },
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
        domain: template.domain,
        scope: json(template.scope),
        stages: json(template.stages),
        approvedBy: approverId,
        approvedAt: new Date(),
      },
      update: {
        name: template.name,
        status: template.status,
        version: template.version,
        domain: template.domain,
        scope: json(template.scope),
        stages: json(template.stages),
        ...(approverId ? { approvedBy: approverId } : {}),
      },
    });
  }
  await prisma.careTemplate.updateMany({
    where: {
      id: { in: RETIRED_CARE_TEMPLATE_IDS },
      status: { not: 'RETIRED' },
    },
    data: { status: 'RETIRED', retiredAt: new Date() },
  });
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
