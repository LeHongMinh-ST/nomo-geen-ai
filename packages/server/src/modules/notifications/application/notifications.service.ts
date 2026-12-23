import { Inject, Injectable, Logger } from '@nestjs/common';
import type { NotificationCategory } from '@prisma/client';
import { notFound } from '../../../shared/errors/domain-error.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import {
  assertNotificationContent,
  defaultPriority,
  type NotificationTab,
  notificationCategoriesForTab,
  shouldCreateNotification,
} from '../domain/notification.js';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
} from '../domain/notification.repository.js';
import { PushNotificationService } from './push-notification.service.js';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly repo: NotificationRepository,
    private readonly households: HouseholdService,
    private readonly push: PushNotificationService,
  ) {}

  async list(householdId: string) {
    const [items, unreadCount] = await Promise.all([
      this.repo.list(householdId),
      this.repo.countUnread(householdId),
    ]);
    return {
      items: items.map((item) => ({
        notificationId: item.id,
        category: item.category,
        priority: item.priority,
        title: item.title,
        body: item.body,
        payloadRefs: item.payloadRefs,
        readAt: item.readAt,
        createdAt: item.createdAt,
      })),
      unreadCount,
    };
  }

  async markRead(householdId: string, id: string) {
    const notification = await this.repo.findById(id);
    if (!notification || notification.householdId !== householdId) {
      throw notFound('NOTIFICATION_NOT_FOUND', 'Không tìm thấy thông báo.');
    }
    if (notification.readAt) return notification;
    return this.repo.markRead(id);
  }

  async markAllRead(householdId: string, tab?: NotificationTab) {
    const count = await this.repo.markAllRead(
      householdId,
      notificationCategoriesForTab(tab),
    );
    return { updated: count };
  }

  async deleteAll(householdId: string, tab?: NotificationTab) {
    const deleted = await this.repo.deleteAll(
      householdId,
      notificationCategoriesForTab(tab),
    );
    return { deleted };
  }

  async createForHousehold(input: {
    householdId: string;
    category: NotificationCategory;
    sourceEventId: string;
    title: string;
    body: string;
    payloadRefs: Record<string, unknown>;
    severity?: string;
  }) {
    assertNotificationContent(input.title, input.body);
    const { household } = await this.households.getHousehold(input.householdId);
    if (household.status !== 'ACTIVE') return null;
    const priority = defaultPriority(input.category, input.severity);
    const allowed = shouldCreateNotification({
      category: input.category,
      priority,
      preferences: {
        notifyWeather: household.notifyWeather,
        notifyDiagnosis: household.notifyDiagnosis,
        notifyCapture: household.notifyCapture,
        notifyReminder: household.reminderEnabled,
      },
    });
    if (!allowed) return null;
    const result = await this.repo.createUnique({
      householdId: input.householdId,
      category: input.category,
      priority,
      title: input.title,
      body: input.body,
      payloadRefs: input.payloadRefs,
      sourceEventId: input.sourceEventId,
    });
    if (result.created) {
      try {
        await this.push.sendForNotification({
          notification: result.notification,
          household,
        });
      } catch (error) {
        this.logger.warn(
          `Push dispatch skipped: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return result.notification;
  }
}
