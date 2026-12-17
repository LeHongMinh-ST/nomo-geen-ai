import { Module } from '@nestjs/common';
import { FarmRecordsController } from './api/farm-records.controller.js';
import { FarmRecordsService } from './application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from './infrastructure/prisma-farm-records.repository.js';

@Module({
  controllers: [FarmRecordsController],
  providers: [FarmRecordsService, PrismaFarmRecordsRepository],
  exports: [FarmRecordsService],
})
export class FarmRecordsModule {}
