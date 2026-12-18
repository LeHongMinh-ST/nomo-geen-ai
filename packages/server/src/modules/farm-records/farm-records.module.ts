import { Module } from '@nestjs/common';
import { DiagnosisModule } from '../diagnosis/diagnosis.module.js';
import { FarmRecordsController } from './api/farm-records.controller.js';
import { FarmRecordsService } from './application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from './infrastructure/prisma-farm-records.repository.js';

@Module({
  imports: [DiagnosisModule],
  controllers: [FarmRecordsController],
  providers: [FarmRecordsService, PrismaFarmRecordsRepository],
  exports: [FarmRecordsService],
})
export class FarmRecordsModule {}
