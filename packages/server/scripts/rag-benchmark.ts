import { ConfigService } from '@nestjs/config';
import { PrismaKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/prisma-knowledge-chunk.index.js';
import { QdrantKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/qdrant-knowledge-chunk.index.js';
import { PrismaService } from '../src/shared/database/prisma.service.js';
import type { EmbeddingDescriptor } from '../src/shared/vector/embedding.types.js';
import { loadProjectEnv } from './load-env.js';

loadProjectEnv();

interface BenchRow {
  id: string;
  knowledgeItemId: string;
  content: string;
  embedding: string;
  embeddingDescriptor: string;
}

function numericArg(name: string, fallback: number): number {
  const index = process.argv.indexOf(name);
  if (index < 0) return fallback;
  const parsed = Number(process.argv[index + 1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const position = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[position] ?? 0;
}

async function main() {
  const runs = Math.min(numericArg('--runs', 20), 1000);
  const limit = numericArg('--limit', 5);
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const config = new ConfigService(process.env);
    const adapter =
      config.get<string>('VECTOR_STORE') === 'qdrant'
        ? new QdrantKnowledgeChunkIndex(prisma, config)
        : new PrismaKnowledgeChunkIndex(prisma);
    const rows = await prisma.$queryRaw<BenchRow[]>`
      SELECT
        c."id", c."knowledgeItemId", c."content",
        c."embedding"::text AS "embedding",
        c."embeddingDescriptor"::text AS "embeddingDescriptor"
      FROM "KnowledgeChunk" c
      JOIN "KnowledgeItem" k
        ON k."id" = c."knowledgeItemId"
       AND k."version" = c."knowledgeVersion"
       AND k."status" = 'APPROVED'
      WHERE c."isActive" = true
        AND c."embedding" IS NOT NULL
      ORDER BY c."updatedAt" DESC
      LIMIT ${Math.max(runs, 20)}
    `;
    if (rows.length === 0) {
      console.log(
        JSON.stringify({
          vectorStore: config.get<string>('VECTOR_STORE') ?? 'pgvector',
          error: 'NO_EMBEDDINGS',
          message:
            'Chưa có KnowledgeChunk embedding; cấu hình provider và chạy rag:reindex trước.',
        }),
      );
      process.exitCode = 1;
      return;
    }
    const itemIds = [...new Set(rows.map((row) => row.knowledgeItemId))];
    const latencies: number[] = [];
    let hitsFound = 0;
    for (let index = 0; index < runs; index += 1) {
      const row = rows[index % rows.length];
      if (!row) continue;
      const descriptor = JSON.parse(
        row.embeddingDescriptor,
      ) as EmbeddingDescriptor;
      const vector = JSON.parse(row.embedding) as number[];
      const startedAt = performance.now();
      const hits = await adapter.vectorSearch({
        vector,
        descriptor,
        knowledgeItemIds: itemIds,
        limit,
      });
      latencies.push(performance.now() - startedAt);
      if (hits.some((hit) => hit.content === row.content)) hitsFound += 1;
    }
    const avg =
      latencies.reduce((sum, value) => sum + value, 0) /
      Math.max(1, latencies.length);
    console.log(
      JSON.stringify(
        {
          vectorStore: config.get<string>('VECTOR_STORE') ?? 'pgvector',
          chunks: rows.length,
          runs: latencies.length,
          limit,
          recallAtK: hitsFound / Math.max(1, latencies.length),
          p50Ms: Number(percentile(latencies, 0.5).toFixed(2)),
          p95Ms: Number(percentile(latencies, 0.95).toFixed(2)),
          avgMs: Number(avg.toFixed(2)),
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

await main();
