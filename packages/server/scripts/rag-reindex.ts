import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { AiCallLogService } from '../src/modules/ai-gateway/application/ai-call-log.service.js';
import { AiGatewayService } from '../src/modules/ai-gateway/application/ai-gateway.service.js';
import { ModelRouterService } from '../src/modules/ai-gateway/application/model-router.service.js';
import { ProviderRegistry } from '../src/modules/ai-gateway/application/provider-registry.service.js';
import { AiRoutingConfigService } from '../src/modules/ai-gateway/infrastructure/config/ai-routing.config.js';
import { KnowledgeChunkService } from '../src/modules/knowledge/application/knowledge-chunk.service.js';
import { KnowledgeIngestionService } from '../src/modules/knowledge/application/knowledge-ingestion.service.js';
import { KnowledgeReindexService } from '../src/modules/knowledge/application/knowledge-reindex.service.js';
import { PrismaKnowledgeRepository } from '../src/modules/knowledge/infrastructure/prisma-knowledge.repository.js';
import { PrismaKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/prisma-knowledge-chunk.index.js';
import { QdrantKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/qdrant-knowledge-chunk.index.js';
import { PrismaService } from '../src/shared/database/prisma.service.js';

for (const candidate of [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../../.env'),
]) {
  if (existsSync(candidate) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(candidate);
      break;
    } catch {
      // ignore malformed optional env file; explicit env still works
    }
  }
}

function numericArg(name: string): number | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const raw = process.argv[index + 1];
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function multiArg(name: string): string[] | undefined {
  const values: string[] = [];
  for (let index = 0; index < process.argv.length; index += 1) {
    if (process.argv[index] === name && process.argv[index + 1]) {
      values.push(process.argv[index + 1] as string);
    }
  }
  return values.length > 0 ? values : undefined;
}

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const config = new ConfigService(process.env as Record<string, unknown>);
    const routingConfig = new AiRoutingConfigService(config);
    const registry = new ProviderRegistry(config, routingConfig);
    const callLogs = new AiCallLogService(prisma);
    const router = new ModelRouterService(registry, callLogs, routingConfig);
    const gateway = new AiGatewayService(router);
    const repo = new PrismaKnowledgeRepository(prisma);
    const index =
      config.get<string>('VECTOR_STORE') === 'qdrant'
        ? new QdrantKnowledgeChunkIndex(prisma, config)
        : new PrismaKnowledgeChunkIndex(prisma);
    const chunks = new KnowledgeChunkService(repo, index);
    const ingestion = new KnowledgeIngestionService(gateway, chunks);
    const reindex = new KnowledgeReindexService(repo, ingestion, index);
    const summary = await reindex.run({
      dryRun: process.argv.includes('--dry-run'),
      force: process.argv.includes('--force'),
      limit: numericArg('--limit'),
      batchSize: numericArg('--batch'),
      itemIds: multiArg('--item-id'),
    });
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.dryRun && summary.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

await main();
