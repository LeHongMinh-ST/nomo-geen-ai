import type {
  Notification,
  NotificationCategory,
  NotificationPriority,
} from '@prisma/client';

export const NOTIFICATION_REPOSITORY = Symbol('NOTIFICATION_REPOSITORY');

export interface NotificationRepository {
  createUnique(input: {
    householdId: string;
    category: NotificationCategory;
    priority: NotificationPriority;
    title: string;
    body: string;
    payloadRefs: Record<string, unknown>;
    sourceEventId: string;
  }): Promise<{ notification: Notification; created: boolean }>;
  list(householdId: string): Promise<Notification[]>;
  countUnread(householdId: string): Promise<number>;
  findById(id: string): Promise<Notification | null>;
  markRead(id: string): Promise<Notification>;
  markAllRead(
    householdId: string,
    categories?: NotificationCategory[],
  ): Promise<number>;
  deleteAll(
    householdId: string,
    categories?: NotificationCategory[],
  ): Promise<number>;
}
