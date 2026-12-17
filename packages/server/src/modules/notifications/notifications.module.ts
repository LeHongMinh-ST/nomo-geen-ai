import { Module } from '@nestjs/common';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { NotificationsController } from './api/notifications.controller.js';
import { NotificationsConsumer } from './application/notifications.consumer.js';
import { NotificationsService } from './application/notifications.service.js';
import { NOTIFICATION_REPOSITORY } from './domain/notification.repository.js';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository.js';

@Module({
  imports: [AccessHouseholdModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationsConsumer,
    {
      provide: NOTIFICATION_REPOSITORY,
      useClass: PrismaNotificationRepository,
    },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
