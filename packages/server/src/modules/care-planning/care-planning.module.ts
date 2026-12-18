import { Module } from '@nestjs/common';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { CareController } from './api/care.controller.js';
import { CarePlanningService } from './application/care-planning.service.js';
import { CareReminderScheduler } from './application/care-reminder.scheduler.js';
import { CarePlanningAdapter } from './infrastructure/care-planning.adapter.js';

@Module({
  imports: [AccessHouseholdModule],
  controllers: [CareController],
  providers: [CarePlanningService, CarePlanningAdapter, CareReminderScheduler],
  exports: [CarePlanningService, CarePlanningAdapter],
})
export class CarePlanningModule {}
