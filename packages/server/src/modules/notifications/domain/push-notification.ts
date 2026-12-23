import type {
  NotificationCategory,
  NotificationPriority,
} from '@prisma/client';

export const PUSH_QUIET_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export interface PushQuietHours {
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Check whether `now` falls inside the household's quiet-hours window (Vietnam time). */
export function isWithinQuietHours(
  start: string | null | undefined,
  end: string | null | undefined,
  now: Date,
  timeZone: string = PUSH_QUIET_TIME_ZONE,
): boolean {
  if (!start || !end) return false;
  if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(end)) return false;
  if (start === end) return false;
  const current = localTime(now, timeZone);
  if (start < end) return current >= start && current < end;
  return current >= start || current < end;
}

function localTime(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
}

export function shouldSendPush(input: {
  category: NotificationCategory;
  priority: NotificationPriority;
  quietHours: PushQuietHours;
  now: Date;
  timeZone?: string;
}): boolean {
  if (input.priority === 'URGENT' || input.category === 'SAFETY_ALERT') {
    return true;
  }
  return !isWithinQuietHours(
    input.quietHours.quietHoursStart,
    input.quietHours.quietHoursEnd,
    input.now,
    input.timeZone,
  );
}

export interface PushPayload {
  notificationId: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  body: string;
  url: string;
  tag: string;
  timestamp: number;
  requireInteraction: boolean;
}

function refString(refs: unknown, key: string): string | null {
  if (typeof refs !== 'object' || refs === null || Array.isArray(refs)) {
    return null;
  }
  const value = (refs as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** In-app destination opened when the user taps the OS push notification. */
export function pushDestinationUrl(
  category: NotificationCategory,
  payloadRefs: unknown,
): string {
  if (category === 'DIAGNOSIS_RESULT') {
    const caseId = refString(payloadRefs, 'caseId');
    return caseId
      ? `/capture?case=${encodeURIComponent(caseId)}`
      : '/notifications';
  }
  if (category === 'CARE_REMINDER') {
    const taskId =
      refString(payloadRefs, 'careTaskId') ?? refString(payloadRefs, 'taskId');
    return taskId ? `/home?taskId=${encodeURIComponent(taskId)}` : '/home';
  }
  if (category === 'SAFETY_ALERT') {
    const taskId =
      refString(payloadRefs, 'careTaskId') ?? refString(payloadRefs, 'taskId');
    return taskId ? `/farm?taskId=${encodeURIComponent(taskId)}` : '/farm';
  }
  return '/notifications';
}

export function buildPushPayload(notification: {
  id: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  body: string;
  payloadRefs: unknown;
}): PushPayload {
  return {
    notificationId: notification.id,
    category: notification.category,
    priority: notification.priority,
    title: notification.title,
    body: notification.body,
    url: pushDestinationUrl(notification.category, notification.payloadRefs),
    tag: notification.id,
    timestamp: Date.now(),
    requireInteraction: notification.priority === 'URGENT',
  };
}
