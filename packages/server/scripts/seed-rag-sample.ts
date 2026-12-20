import { readFileSync } from 'node:fs';
import { type Prisma, PrismaClient } from '@prisma/client';
import { KNOWLEDGE_INGESTION_EVENT } from '../src/modules/knowledge/domain/knowledge.events.js';
import { uuidv7 } from '../src/shared/utils/uuid-v7.js';
import { loadProjectEnv } from './load-env.js';

loadProjectEnv();

const prisma = new PrismaClient();
const EDITOR_ID = '01900000-0000-7000-8000-000000000101';
const ADMIN_ID = '01900000-0000-7000-8000-000000000102';

async function main() {
  const approve = process.argv.includes('--approve');
  const items = JSON.parse(
    readFileSync(
      new URL('../prisma/seed-data/knowledge-rag-sample.json', import.meta.url),
      'utf8',
    ),
  ) as Array<{
    externalId: string;
    kind: 'GUIDE' | 'PEST_DISEASE' | 'SAFETY_NOTICE' | 'CARE_NOTE';
    title: string;
    summary: string;
    content: unknown[];
    scope: Record<string, unknown>;
    sources: unknown[];
  }>;
  let created = 0;
  for (const item of items) {
    const existing = await prisma.knowledgeItem.findUnique({
      where: { externalId: item.externalId },
    });
    if (existing) continue;
    const id = uuidv7();
    await prisma.$transaction(async (tx) => {
      await tx.knowledgeItem.create({
        data: {
          id,
          externalId: item.externalId,
          kind: item.kind,
          title: item.title,
          summary: item.summary,
          content: item.content as Prisma.InputJsonValue,
          scope: item.scope as Prisma.InputJsonValue,
          sources: item.sources as Prisma.InputJsonValue,
          status: approve ? 'APPROVED' : 'REVIEW',
          version: 1,
          authorId: EDITOR_ID,
          ...(approve ? { approvedBy: ADMIN_ID, approvedAt: new Date() } : {}),
        },
      });
      if (approve) {
        await tx.outboxEvent.create({
          data: {
            id: uuidv7(),
            type: KNOWLEDGE_INGESTION_EVENT,
            version: 1,
            aggregateId: id,
            payload: { knowledgeItemId: id, knowledgeVersion: 1 },
          },
        });
      }
    });
    created += 1;
  }
  console.log(
    JSON.stringify({
      created,
      status: approve ? 'APPROVED (đã xếp hàng embedding)' : 'REVIEW',
    }),
  );
}

await main().finally(() => prisma.$disconnect());
