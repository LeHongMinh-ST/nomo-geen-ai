import { ConfigService } from '@nestjs/config';
import { QdrantKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/qdrant-knowledge-chunk.index.js';
import { PrismaService } from '../src/shared/database/prisma.service.js';
import { loadProjectEnv } from './load-env.js';

loadProjectEnv();

function numericArg(name: string): number | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const parsed = Number(process.argv[index + 1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function stringArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : undefined;
}

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const config = new ConfigService(process.env);
    const adapter = new QdrantKnowledgeChunkIndex(prisma, config);
    const summary = await adapter.syncFromRelational({
      dryRun: process.argv.includes('--dry-run'),
      limit: numericArg('--limit'),
      cursor: stringArg('--cursor'),
    });
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

await main();
