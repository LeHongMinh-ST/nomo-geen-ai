import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiGatewayModule } from '../../platform/ai-gateway/ai-gateway.module.js';
import { PrismaService } from '../../shared/database/prisma.service.js';
import { KnowledgeController } from './api/knowledge.controller.js';
import { KnowledgeService } from './application/knowledge.service.js';
import { KnowledgeAuditService } from './application/knowledge-audit.service.js';
import { KnowledgeChunkService } from './application/knowledge-chunk.service.js';
import { KnowledgeEmbeddingStatusService } from './application/knowledge-embedding-status.service.js';
import { KnowledgeImportService } from './application/knowledge-import.service.js';
import { KnowledgeIngestionHandler } from './application/knowledge-ingestion.handler.js';
import { KnowledgeIngestionService } from './application/knowledge-ingestion.service.js';
import { KnowledgeReindexService } from './application/knowledge-reindex.service.js';
import { KnowledgeSearchService } from './application/knowledge-search.service.js';
import { PestDiseaseService } from './application/pest-disease.service.js';
import { ProductCatalogService } from './application/product-catalog.service.js';
import { ReferenceCatalogService } from './application/reference-catalog.service.js';
import { UnansweredQuestionService } from './application/unanswered-question.service.js';
import { KNOWLEDGE_REPOSITORY } from './domain/knowledge.repository.js';
import { KNOWLEDGE_INGESTION_STATE_REPOSITORY } from './domain/knowledge-ingestion-state.js';
import {
  KNOWLEDGE_CHUNK_INDEX_PORT,
  KNOWLEDGE_SEARCH_PORT,
} from './domain/knowledge-search.port.js';
import { PrismaKnowledgeRepository } from './infrastructure/prisma-knowledge.repository.js';
import { PrismaKnowledgeChunkIndex } from './infrastructure/prisma-knowledge-chunk.index.js';
import { PrismaKnowledgeIngestionStateRepository } from './infrastructure/prisma-knowledge-ingestion-state.repository.js';
import { QdrantKnowledgeChunkIndex } from './infrastructure/qdrant-knowledge-chunk.index.js';

@Module({
  imports: [AiGatewayModule],
  controllers: [KnowledgeController],
  providers: [
    KnowledgeService,
    KnowledgeAuditService,
    KnowledgeChunkService,
    KnowledgeIngestionService,
    KnowledgeIngestionHandler,
    KnowledgeImportService,
    KnowledgeEmbeddingStatusService,
    KnowledgeReindexService,
    KnowledgeSearchService,
    PestDiseaseService,
    ProductCatalogService,
    ReferenceCatalogService,
    UnansweredQuestionService,
    {
      provide: KNOWLEDGE_INGESTION_STATE_REPOSITORY,
      useClass: PrismaKnowledgeIngestionStateRepository,
    },
    {
      provide: KNOWLEDGE_REPOSITORY,
      useClass: PrismaKnowledgeRepository,
    },
    {
      provide: KNOWLEDGE_CHUNK_INDEX_PORT,
      inject: [ConfigService, PrismaService],
      useFactory: (config: ConfigService, prisma: PrismaService) =>
        config.get<string>('VECTOR_STORE') === 'qdrant'
          ? new QdrantKnowledgeChunkIndex(prisma, config)
          : new PrismaKnowledgeChunkIndex(prisma),
    },
    {
      provide: KNOWLEDGE_SEARCH_PORT,
      useExisting: KnowledgeSearchService,
    },
  ],
  exports: [
    KnowledgeService,
    KnowledgeChunkService,
    KnowledgeIngestionService,
    KnowledgeImportService,
    KnowledgeEmbeddingStatusService,
    KnowledgeReindexService,
    KNOWLEDGE_SEARCH_PORT,
    PestDiseaseService,
    ProductCatalogService,
    ReferenceCatalogService,
    UnansweredQuestionService,
  ],
})
export class KnowledgeModule {}
