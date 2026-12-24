import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../../platform/ai-gateway/ai-gateway.module.js';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { CarePlanningModule } from '../care-planning/care-planning.module.js';
import { FarmRecordsModule } from '../farm-records/farm-records.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { SafetyDecisionModule } from '../safety-decision/safety-decision.module.js';
import { CaptureController } from './api/capture.controller.js';
import { CaptureService } from './application/capture.service.js';
import { CAPTURE_REPOSITORY } from './domain/capture.repository.js';
import { PrismaCaptureRepository } from './infrastructure/prisma-capture.repository.js';

@Module({
  imports: [
    AccessHouseholdModule,
    AiGatewayModule,
    CarePlanningModule,
    KnowledgeModule,
    FarmRecordsModule,
    SafetyDecisionModule,
  ],
  controllers: [CaptureController],
  providers: [
    CaptureService,
    {
      provide: CAPTURE_REPOSITORY,
      useClass: PrismaCaptureRepository,
    },
  ],
  exports: [CaptureService],
})
export class CaptureModule {}
