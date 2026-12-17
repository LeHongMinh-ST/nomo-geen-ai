import { Module } from '@nestjs/common';
import { KnowledgeController } from './api/knowledge.controller.js';
import { KnowledgeService } from './application/knowledge.service.js';
import { PestDiseaseService } from './application/pest-disease.service.js';
import { ReferenceCatalogService } from './application/reference-catalog.service.js';
import { UnansweredQuestionService } from './application/unanswered-question.service.js';
import { KNOWLEDGE_REPOSITORY } from './domain/knowledge.repository.js';
import { PrismaKnowledgeRepository } from './infrastructure/prisma-knowledge.repository.js';

@Module({
  controllers: [KnowledgeController],
  providers: [
    KnowledgeService,
    PestDiseaseService,
    ReferenceCatalogService,
    UnansweredQuestionService,
    {
      provide: KNOWLEDGE_REPOSITORY,
      useClass: PrismaKnowledgeRepository,
    },
  ],
  exports: [
    KnowledgeService,
    PestDiseaseService,
    ReferenceCatalogService,
    UnansweredQuestionService,
  ],
})
export class KnowledgeModule {}
