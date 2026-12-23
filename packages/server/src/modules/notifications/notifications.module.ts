import { Module } from '@nestjs/common';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { NotificationsController } from './api/notifications.controller.js';
import { NotificationsConsumer } from './application/notifications.consumer.js';
import { NotificationsService } from './application/notifications.service.js';
import { PushNotificationService } from './application/push-notification.service.js';
import { NOTIFICATION_REPOSITORY } from './domain/notification.repository.js';
import { PUSH_SUBSCRIPTION_REPOSITORY } from './domain/push-subscription.repository.js';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository.js';
import { PrismaPushSubscriptionRepository } from './infrastructure/prisma-push-subscription.repository.js';

@Module({
  imports: [AccessHouseholdModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationsConsumer,
    PushNotificationService,
    {
      provide: NOTIFICATION_REPOSITORY,
      useClass: PrismaNotificationRepository,
    },
    {
      provide: PUSH_SUBSCRIPTION_REPOSITORY,
      useClass: PrismaPushSubscriptionRepository,
    },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
