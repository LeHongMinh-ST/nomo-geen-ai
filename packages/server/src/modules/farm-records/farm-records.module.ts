import { Module } from '@nestjs/common';
import { CarePlanningModule } from '../care-planning/care-planning.module.js';
import { DiagnosisModule } from '../diagnosis/diagnosis.module.js';
import { SafetyDecisionModule } from '../safety-decision/safety-decision.module.js';
import { FarmRecordsController } from './api/farm-records.controller.js';
import { FarmRecordsService } from './application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from './infrastructure/prisma-farm-records.repository.js';

@Module({
  imports: [DiagnosisModule, CarePlanningModule, SafetyDecisionModule],
  controllers: [FarmRecordsController],
  providers: [FarmRecordsService, PrismaFarmRecordsRepository],
  exports: [FarmRecordsService],
})
export class FarmRecordsModule {}
