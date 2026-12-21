import { readFileSync } from 'node:fs';
import { type Prisma, PrismaClient } from '@prisma/client';
import { KNOWLEDGE_INGESTION_EVENT } from '../src/modules/knowledge/domain/knowledge.events.js';
import { DEFAULT_KNOWLEDGE_CHUNKER_POLICY } from '../src/modules/knowledge/domain/knowledge-chunker.js';
import { uuidv7 } from '../src/shared/id/uuid-v7.js';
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
        await tx.knowledgeIngestionState.create({
          data: {
            id: uuidv7(),
            knowledgeItemId: id,
            knowledgeVersion: 1,
            status: 'PENDING',
            attempts: 0,
            chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
          },
        });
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
  const sampleItems = await prisma.knowledgeItem.findMany({
    where: { externalId: { in: items.map((item) => item.externalId) } },
    select: { id: true, externalId: true, status: true, version: true },
  });
  const sampleIds = sampleItems.map((item) => item.id);
  const [activeChunks, pendingEmbeddingEvents] = await Promise.all([
    prisma.knowledgeChunk.count({
      where: { knowledgeItemId: { in: sampleIds }, isActive: true },
    }),
    prisma.outboxEvent.count({
      where: {
        type: KNOWLEDGE_INGESTION_EVENT,
        aggregateId: { in: sampleIds },
        status: { in: ['PENDING', 'PROCESSING'] },
      },
    }),
  ]);
  const approved = sampleItems.filter(
    (item) => item.status === 'APPROVED',
  ).length;
  console.log(
    JSON.stringify(
      {
        created,
        total: sampleItems.length,
        approved,
        review: sampleItems.filter((item) => item.status === 'REVIEW').length,
        status: approve ? 'APPROVED (đã xếp hàng embedding)' : 'REVIEW',
        activeChunks,
        pendingEmbeddingEvents,
        embeddingState:
          activeChunks > 0
            ? 'ACTIVE_CHUNKS_PRESENT'
            : 'NO_ACTIVE_CHUNKS_LEXICAL_FALLBACK',
        note:
          activeChunks > 0
            ? 'Đã có chunk active; kiểm tra GET /api/v1/knowledge/embeddings/status.'
            : 'Chưa có chunk/vector: seed không tự sinh embedding. Nếu chưa cấu hình embedding provider hoặc worker chưa xử lý outbox, RAG dùng lexical fallback; xem docs/runbook-rag.md.',
      },
      null,
      2,
    ),
  );
}

await main().finally(() => prisma.$disconnect());
