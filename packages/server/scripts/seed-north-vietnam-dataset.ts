import { readFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { KNOWLEDGE_INGESTION_EVENT } from '../src/modules/knowledge/domain/knowledge.events.js';
import { DEFAULT_KNOWLEDGE_CHUNKER_POLICY } from '../src/modules/knowledge/domain/knowledge-chunker.js';
import {
  type NorthVietnamDataset,
  prepareNorthVietnamDataset,
} from '../src/modules/knowledge/domain/north-vietnam-dataset.js';
import { uuidv7 } from '../src/shared/id/uuid-v7.js';
import { normalizeText } from '../src/shared/text/text.util.js';
import { loadProjectEnv } from './load-env.js';

loadProjectEnv();

const DATA_DIR = new URL('../prisma/seed-data/north-vietnam/', import.meta.url);
const dryRun = process.argv.includes('--dry-run');
const exportKnowledge = process.argv.includes('--export-knowledge');

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(name, DATA_DIR), 'utf8')) as T;
}

function loadDataset(): {
  dataset: NorthVietnamDataset;
  artifacts: ReturnType<typeof prepareNorthVietnamDataset>['artifacts'];
  importItems: ReturnType<typeof prepareNorthVietnamDataset>['importItems'];
} {
  const sources = readJson<unknown[]>('sources.json');
  const species = readJson<{ species: unknown[] }>('species.json').species;
  const crop = readJson<{ profiles: unknown[] }>('crop-diseases.json').profiles;
  const livestock = readJson<{ profiles: unknown[] }>(
    'livestock-diseases.json',
  ).profiles;
  const aqua = readJson<{ profiles: unknown[] }>('aqua-diseases.json').profiles;
  const result = prepareNorthVietnamDataset(sources, species, [
    ...crop,
    ...livestock,
    ...aqua,
  ]);
  if (result.errors.length > 0) {
    throw new Error(
      `Dataset Bắc Bộ không hợp lệ:\n${result.errors.map((error) => `- ${error}`).join('\n')}`,
    );
  }
  return result;
}

async function main(): Promise<void> {
  const { dataset, artifacts, importItems } = loadDataset();
  const summary = {
    species: dataset.species.length,
    speciesByDomain: {
      CROP: dataset.species.filter((item) => item.domain === 'CROP').length,
      LIVESTOCK: dataset.species.filter((item) => item.domain === 'LIVESTOCK')
        .length,
      AQUA: dataset.species.filter((item) => item.domain === 'AQUA').length,
    },
    diseases: dataset.diseases.length,
    diseasesByDomain: {
      CROP: dataset.diseases.filter((item) => item.domain === 'CROP').length,
      LIVESTOCK: dataset.diseases.filter((item) => item.domain === 'LIVESTOCK')
        .length,
      AQUA: dataset.diseases.filter((item) => item.domain === 'AQUA').length,
    },
    sources: dataset.sources.length,
    knowledgeItems: artifacts.length,
    dryRun,
  };

  if (exportKnowledge) {
    const output = importItems.map((item) => JSON.stringify(item)).join('\n');
    console.log(output);
    return;
  }
  if (dryRun) {
    console.log(JSON.stringify({ ...summary, status: 'VALID' }, null, 2));
    return;
  }

  const prisma = new PrismaClient();
  try {
    const editor = await prisma.adminUser.findFirst({
      where: { role: 'EDITOR', isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    const admin = await prisma.adminUser.findFirst({
      where: { role: 'ADMIN', isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!editor || !admin || editor.id === admin.id) {
      throw new Error(
        'Cần tài khoản quản trị EDITOR và ADMIN đã seed (chạy `make db-seed` trước) để duyệt dữ liệu mẫu Bắc Bộ.',
      );
    }

    for (const species of dataset.species) {
      const metadata = {
        domain: species.domain,
        scientificName: species.scientificName,
        role: species.role,
        region: 'Bac Bo va trung du mien nui phia Bac',
        sourceIds: species.sourceIds,
        dataset: 'north-vietnam@1',
      } satisfies Prisma.InputJsonObject;
      await prisma.referenceEntry.upsert({
        where: { code: species.code },
        create: {
          id: uuidv7(),
          kind: 'SPECIES',
          code: species.code,
          name: species.name,
          normalizedName: normalizeText(species.name),
          aliases: species.aliases,
          isGeneric: false,
          status: 'ACTIVE',
          version: 1,
          metadata,
        },
        update: {
          name: species.name,
          normalizedName: normalizeText(species.name),
          aliases: species.aliases,
          status: 'ACTIVE',
          metadata,
        },
      });
    }

    let queued = 0;
    let skippedEmbedded = 0;
    const now = new Date();
    for (const artifact of artifacts) {
      const existingItem = await prisma.knowledgeItem.findUnique({
        where: { externalId: artifact.externalId },
        select: { id: true },
      });
      const knowledgeItemId = existingItem?.id ?? artifact.knowledgeItemId;
      const item = await prisma.knowledgeItem.upsert({
        where: { id: knowledgeItemId },
        create: {
          id: knowledgeItemId,
          externalId: artifact.externalId,
          kind: artifact.kind,
          title: artifact.title,
          summary: artifact.summary,
          content: artifact.content as Prisma.InputJsonValue,
          scope: artifact.scope as Prisma.InputJsonValue,
          sources: artifact.sources as Prisma.InputJsonValue,
          status: 'APPROVED',
          version: 1,
          authorId: editor.id,
          approvedBy: admin.id,
          approvedAt: now,
        },
        update: {
          externalId: artifact.externalId,
          kind: artifact.kind,
          title: artifact.title,
          summary: artifact.summary,
          content: artifact.content as Prisma.InputJsonValue,
          scope: artifact.scope as Prisma.InputJsonValue,
          sources: artifact.sources as Prisma.InputJsonValue,
          status: 'APPROVED',
          approvedBy: admin.id,
          approvedAt: now,
        },
      });

      await prisma.pestDiseaseProfile.upsert({
        where: { id: artifact.profileId },
        create: {
          id: artifact.profileId,
          knowledgeItemId: item.id,
          knowledgeVersion: item.version,
          domain: artifact.profile.domain,
          speciesIds: artifact.profile.speciesIds as Prisma.InputJsonValue,
          commonName: artifact.profile.commonName,
          scientificName: artifact.profile.scientificName,
          symptomTags: artifact.profile.symptomTags as Prisma.InputJsonValue,
          severity: artifact.profile.severity,
          spreadRisk: artifact.profile.spreadRisk,
          ipmSteps: artifact.profile.ipmSteps as Prisma.InputJsonValue,
          sources: artifact.profile.sources as Prisma.InputJsonValue,
          scope: artifact.profile.scope as Prisma.InputJsonValue,
          status: 'APPROVED',
          version: 1,
          authorId: editor.id,
          approvedBy: admin.id,
          approvedAt: now,
        },
        update: {
          knowledgeItemId: item.id,
          knowledgeVersion: item.version,
          domain: artifact.profile.domain,
          speciesIds: artifact.profile.speciesIds as Prisma.InputJsonValue,
          commonName: artifact.profile.commonName,
          scientificName: artifact.profile.scientificName,
          symptomTags: artifact.profile.symptomTags as Prisma.InputJsonValue,
          severity: artifact.profile.severity,
          spreadRisk: artifact.profile.spreadRisk,
          ipmSteps: artifact.profile.ipmSteps as Prisma.InputJsonValue,
          sources: artifact.profile.sources as Prisma.InputJsonValue,
          scope: artifact.profile.scope as Prisma.InputJsonValue,
          status: 'APPROVED',
          approvedBy: admin.id,
          approvedAt: now,
        },
      });

      const state = await prisma.knowledgeIngestionState.findUnique({
        where: {
          knowledgeItemId_knowledgeVersion: {
            knowledgeItemId: item.id,
            knowledgeVersion: item.version,
          },
        },
        select: { status: true },
      });
      if (state?.status === 'EMBEDDED') {
        skippedEmbedded += 1;
        continue;
      }
      await prisma.knowledgeIngestionState.upsert({
        where: {
          knowledgeItemId_knowledgeVersion: {
            knowledgeItemId: item.id,
            knowledgeVersion: item.version,
          },
        },
        create: {
          id: uuidv7(),
          knowledgeItemId: item.id,
          knowledgeVersion: item.version,
          status: 'PENDING',
          attempts: 0,
          chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
        },
        update: {
          status: 'PENDING',
          attempts: 0,
          lastError: null,
          lockedUntil: null,
          chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
        },
      });
      const pendingEvent = await prisma.outboxEvent.count({
        where: {
          type: KNOWLEDGE_INGESTION_EVENT,
          aggregateId: item.id,
          status: { in: ['PENDING', 'PROCESSING'] },
        },
      });
      if (pendingEvent === 0) {
        await prisma.outboxEvent.create({
          data: {
            id: uuidv7(),
            type: KNOWLEDGE_INGESTION_EVENT,
            version: 1,
            aggregateId: item.id,
            payload: {
              knowledgeItemId: item.id,
              knowledgeVersion: item.version,
            },
          },
        });
        queued += 1;
      }
    }

    console.log(
      JSON.stringify(
        {
          ...summary,
          status: 'SEEDED',
          queuedEmbeddings: queued,
          skippedEmbedded,
          note: 'Dữ liệu mẫu đã APPROVED để chạy RAG/vision; cần EDITOR/ADMIN rà soát chuyên môn trước khi dùng production.',
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
