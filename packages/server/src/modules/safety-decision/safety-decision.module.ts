import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { SafetyController } from './api/safety.controller.js';
import { SafetyDecisionService } from './application/safety-decision.service.js';
import { SAFETY_REPOSITORY } from './domain/safety.repository.js';
import { PrismaSafetyRepository } from './infrastructure/prisma-safety.repository.js';

@Module({
  imports: [KnowledgeModule],
  controllers: [SafetyController],
  providers: [
    SafetyDecisionService,
    {
      provide: SAFETY_REPOSITORY,
      useClass: PrismaSafetyRepository,
    },
  ],
  exports: [SafetyDecisionService],
})
export class SafetyDecisionModule {}
