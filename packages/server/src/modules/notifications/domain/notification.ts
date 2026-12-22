import type {
  NotificationCategory,
  NotificationPriority,
} from '@prisma/client';
import { badRequest } from '../../../shared/errors/domain-error.js';

export const NOTIFICATION_TABS = [
  'all',
  'weather',
  'qa',
  'reminder',
  'safety',
] as const;
export type NotificationTab = (typeof NOTIFICATION_TABS)[number];

const TAB_CATEGORIES: Record<
  Exclude<NotificationTab, 'all'>,
  NotificationCategory[]
> = {
  weather: ['WEATHER_ALERT'],
  qa: ['DIAGNOSIS_RESULT'],
  reminder: ['CARE_REMINDER', 'CAPTURE_SAVED'],
  safety: ['SAFETY_ALERT'],
};

export function notificationCategoriesForTab(
  tab: NotificationTab = 'all',
): NotificationCategory[] | undefined {
  return tab === 'all' ? undefined : TAB_CATEGORIES[tab];
}

export interface NotificationPreferences {
  notifyWeather: boolean;
  notifyDiagnosis: boolean;
  notifyCapture: boolean;
  notifyReminder?: boolean;
}

export function defaultPriority(
  category: NotificationCategory,
  severity?: string,
): NotificationPriority {
  if (category === 'WEATHER_ALERT') {
    if (severity === 'SEVERE') return 'URGENT';
    if (severity === 'WARNING') return 'HIGH';
    return 'NORMAL';
  }
  if (category === 'DIAGNOSIS_RESULT') return 'HIGH';
  if (category === 'SAFETY_ALERT') {
    return severity === 'SEVERE' ? 'URGENT' : 'HIGH';
  }
  if (category === 'SYSTEM') return 'NORMAL';
  return 'NORMAL';
}

export function shouldCreateNotification(input: {
  category: NotificationCategory;
  priority: NotificationPriority;
  preferences: NotificationPreferences;
}): boolean {
  if (input.priority === 'URGENT') return true;
  if (input.category === 'SAFETY_ALERT') return true;
  if (input.category === 'CARE_REMINDER') {
    return input.preferences.notifyReminder !== false;
  }
  if (input.category === 'WEATHER_ALERT')
    return input.preferences.notifyWeather;
  if (input.category === 'DIAGNOSIS_RESULT') {
    return input.preferences.notifyDiagnosis;
  }
  if (input.category === 'CAPTURE_SAVED')
    return input.preferences.notifyCapture;
  return true;
}

export function assertNotificationContent(title: string, body: string): void {
  if (!title.trim() || !body.trim()) {
    throw badRequest(
      'INVALID_NOTIFICATION',
      'Thông báo cần tiêu đề và nội dung.',
    );
  }
}
