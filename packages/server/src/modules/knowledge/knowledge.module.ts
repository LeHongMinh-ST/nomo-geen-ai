import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { KnowledgeController } from './api/knowledge.controller.js';
import { KnowledgeService } from './application/knowledge.service.js';
import { KnowledgeChunkService } from './application/knowledge-chunk.service.js';
import { KnowledgeSearchService } from './application/knowledge-search.service.js';
import { PestDiseaseService } from './application/pest-disease.service.js';
import { ProductCatalogService } from './application/product-catalog.service.js';
import { ReferenceCatalogService } from './application/reference-catalog.service.js';
import { UnansweredQuestionService } from './application/unanswered-question.service.js';
import { KNOWLEDGE_REPOSITORY } from './domain/knowledge.repository.js';
import {
  KNOWLEDGE_CHUNK_INDEX_PORT,
  KNOWLEDGE_SEARCH_PORT,
} from './domain/knowledge-search.port.js';
import { PrismaKnowledgeRepository } from './infrastructure/prisma-knowledge.repository.js';
import { PrismaKnowledgeChunkIndex } from './infrastructure/prisma-knowledge-chunk.index.js';

@Module({
  imports: [AiGatewayModule],
  controllers: [KnowledgeController],
  providers: [
    KnowledgeService,
    KnowledgeChunkService,
    KnowledgeSearchService,
    PestDiseaseService,
    ProductCatalogService,
    ReferenceCatalogService,
    UnansweredQuestionService,
    {
      provide: KNOWLEDGE_REPOSITORY,
      useClass: PrismaKnowledgeRepository,
    },
    {
      provide: KNOWLEDGE_CHUNK_INDEX_PORT,
      useClass: PrismaKnowledgeChunkIndex,
    },
    {
      provide: KNOWLEDGE_SEARCH_PORT,
      useExisting: KnowledgeSearchService,
    },
  ],
  exports: [
    KnowledgeService,
    KnowledgeChunkService,
    KNOWLEDGE_SEARCH_PORT,
    PestDiseaseService,
    ProductCatalogService,
    ReferenceCatalogService,
    UnansweredQuestionService,
  ],
})
export class KnowledgeModule {}
