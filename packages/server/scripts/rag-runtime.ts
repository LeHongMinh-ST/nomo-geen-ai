import { ConfigService } from '@nestjs/config';
import { KnowledgeChunkService } from '../src/modules/knowledge/application/knowledge-chunk.service.js';
import { KnowledgeIngestionService } from '../src/modules/knowledge/application/knowledge-ingestion.service.js';
import { KnowledgeReindexService } from '../src/modules/knowledge/application/knowledge-reindex.service.js';
import { PrismaKnowledgeRepository } from '../src/modules/knowledge/infrastructure/prisma-knowledge.repository.js';
import { PrismaKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/prisma-knowledge-chunk.index.js';
import { PrismaKnowledgeIngestionStateRepository } from '../src/modules/knowledge/infrastructure/prisma-knowledge-ingestion-state.repository.js';
import { QdrantKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/qdrant-knowledge-chunk.index.js';
import { AiCallLogService } from '../src/platform/ai-gateway/application/ai-call-log.service.js';
import { AiGatewayService } from '../src/platform/ai-gateway/application/ai-gateway.service.js';
import { ModelRouterService } from '../src/platform/ai-gateway/application/model-router.service.js';
import { ProviderRegistry } from '../src/platform/ai-gateway/application/provider-registry.service.js';
import { AiRoutingConfigService } from '../src/platform/ai-gateway/infrastructure/config/ai-routing.config.js';
import type { PrismaService } from '../src/shared/database/prisma.service.js';

export function buildKnowledgeReindexService(
  prisma: PrismaService,
): KnowledgeReindexService {
  const config = new ConfigService(process.env as Record<string, unknown>);
  const routingConfig = new AiRoutingConfigService(config);
  const registry = new ProviderRegistry(config, routingConfig);
  const callLogs = new AiCallLogService(prisma);
  const router = new ModelRouterService(registry, callLogs, routingConfig);
  const gateway = new AiGatewayService(router);
  const repo = new PrismaKnowledgeRepository(prisma);
  const states = new PrismaKnowledgeIngestionStateRepository(prisma);
  const index =
    config.get<string>('VECTOR_STORE') === 'qdrant'
      ? new QdrantKnowledgeChunkIndex(prisma, config)
      : new PrismaKnowledgeChunkIndex(prisma);
  const chunks = new KnowledgeChunkService(repo, index);
  const ingestion = new KnowledgeIngestionService(
    gateway,
    chunks,
    undefined,
    states,
    config,
  );
  return new KnowledgeReindexService(
    repo,
    ingestion,
    index,
    undefined,
    states,
    routingConfig,
  );
}
