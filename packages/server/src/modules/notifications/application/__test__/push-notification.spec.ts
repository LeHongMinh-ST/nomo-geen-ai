import { ConfigService } from '@nestjs/config';
import type { Household, Notification } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPushPayload,
  isWithinQuietHours,
  pushDestinationUrl,
  shouldSendPush,
} from '../../domain/push-notification.js';
import type {
  PushSubscriptionRecord,
  PushSubscriptionRepository,
} from '../../domain/push-subscription.repository.js';
import { PushNotificationService } from '../push-notification.service.js';

const sendNotificationMock = vi.hoisted(() => vi.fn());

vi.mock('web-push', () => ({
  sendNotification: sendNotificationMock,
}));

const VAPID_ENV = {
  PUSH_VAPID_PUBLIC_KEY: 'test-public-key',
  PUSH_VAPID_PRIVATE_KEY: 'test-private-key',
  PUSH_VAPID_SUBJECT: 'mailto:admin@nomo.vn',
};

function makeService(
  repository: PushSubscriptionRepository,
  env: Record<string, string> = VAPID_ENV,
): PushNotificationService {
  return new PushNotificationService(repository, new ConfigService(env));
}

function memoryRepo(
  initial: PushSubscriptionRecord[] = [],
): PushSubscriptionRepository & { records: PushSubscriptionRecord[] } {
  const records = [...initial];
  return {
    records,
    async upsert(input) {
      const existing = records.find((item) => item.endpoint === input.endpoint);
      if (existing) {
        Object.assign(existing, {
          accountId: input.accountId,
          householdId: input.householdId,
          p256dh: input.p256dh,
          auth: input.auth,
        });
        return;
      }
      records.push({
        id: `sub-${records.length + 1}`,
        accountId: input.accountId,
        householdId: input.householdId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
      });
    },
    async deleteByEndpointForAccount(endpoint, accountId) {
      const before = records.length;
      for (let index = records.length - 1; index >= 0; index -= 1) {
        if (
          records[index].endpoint === endpoint &&
          records[index].accountId === accountId
        ) {
          records.splice(index, 1);
        }
      }
      return before - records.length;
    },
    async deleteById(id) {
      const index = records.findIndex((item) => item.id === id);
      if (index >= 0) records.splice(index, 1);
    },
    async listByHousehold(householdId) {
      return records.filter((item) => item.householdId === householdId);
    },
  };
}

function makeNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 'noti-1',
    householdId: 'hh-1',
    category: 'CARE_REMINDER',
    priority: 'NORMAL',
    title: 'Đến lịch chăm sóc: Tưới cải',
    body: 'Hôm nay bạn cần tưới cải.',
    payloadRefs: { careTaskId: 'task-1' },
    sourceEventId: 'care.task:task-1:2026-12-23:due',
    readAt: null,
    createdAt: new Date('2026-12-23T01:00:00.000Z'),
    ...overrides,
  } as Notification;
}

function makeHousehold(overrides: Partial<Household> = {}): Household {
  return {
    id: 'hh-1',
    ownerAccountId: 'acc-1',
    displayName: 'Hộ Test',
    provinceCode: '01',
    communeCode: '00004',
    textScale: 'normal',
    voiceEnabled: true,
    notifyWeather: true,
    notifyDiagnosis: true,
    notifyCapture: true,
    reminderEnabled: true,
    quietHoursStart: null,
    quietHoursEnd: null,
    goals: [],
    sensitiveGroups: [],
    safetyProfile: null,
    status: 'ACTIVE',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  } as Household;
}

describe('push notification domain', () => {
  it('evaluates quiet hours in Asia/Ho_Chi_Minh including wrap-around', () => {
    // 15:00 UTC = 22:00 Vietnam time.
    expect(
      isWithinQuietHours('22:00', '06:00', new Date('2026-12-23T15:00:00Z')),
    ).toBe(true);
    expect(
      isWithinQuietHours('22:00', '06:00', new Date('2026-12-23T22:30:00Z')),
    ).toBe(true);
    expect(
      isWithinQuietHours('22:00', '06:00', new Date('2026-12-23T23:00:00Z')),
    ).toBe(false);
    expect(
      isWithinQuietHours('22:00', '06:00', new Date(), 'Asia/Ho_Chi_Minh'),
    ).toBe(isWithinQuietHours('22:00', '06:00', new Date()));
  });

  it('keeps safety alerts and urgent notifications outside quiet hours', () => {
    const now = new Date('2026-12-23T15:30:00Z');
    expect(
      shouldSendPush({
        category: 'CARE_REMINDER',
        priority: 'NORMAL',
        quietHours: { quietHoursStart: '22:00', quietHoursEnd: '06:00' },
        now,
      }),
    ).toBe(false);
    expect(
      shouldSendPush({
        category: 'SAFETY_ALERT',
        priority: 'HIGH',
        quietHours: { quietHoursStart: '22:00', quietHoursEnd: '06:00' },
        now,
      }),
    ).toBe(true);
    expect(
      shouldSendPush({
        category: 'WEATHER_ALERT',
        priority: 'URGENT',
        quietHours: { quietHoursStart: '22:00', quietHoursEnd: '06:00' },
        now,
      }),
    ).toBe(true);
  });

  it('maps categories and payload refs to deep links', () => {
    expect(pushDestinationUrl('DIAGNOSIS_RESULT', { caseId: 'case 1' })).toBe(
      '/capture?case=case%201',
    );
    expect(pushDestinationUrl('CARE_REMINDER', { taskId: 'task-1' })).toBe(
      '/home?taskId=task-1',
    );
    expect(pushDestinationUrl('SAFETY_ALERT', { careTaskId: 'task-2' })).toBe(
      '/farm?taskId=task-2',
    );
    expect(pushDestinationUrl('CAPTURE_SAVED', {})).toBe('/notifications');
    const payload = buildPushPayload(makeNotification());
    expect(payload).toMatchObject({
      notificationId: 'noti-1',
      url: '/home?taskId=task-1',
      tag: 'noti-1',
    });
  });
});

describe('PushNotificationService', () => {
  beforeEach(() => {
    sendNotificationMock.mockReset();
    sendNotificationMock.mockResolvedValue({ statusCode: 201, body: '' });
  });

  it('reports public config and disabled mode without VAPID keys', () => {
    expect(makeService(memoryRepo()).getPublicConfig()).toEqual({
      enabled: true,
      publicKey: 'test-public-key',
    });
    expect(makeService(memoryRepo(), {}).getPublicConfig()).toEqual({
      enabled: false,
      publicKey: null,
    });
  });

  it('upserts a subscription per endpoint and unsubscribes only for the owning account', async () => {
    const repo = memoryRepo();
    const service = makeService(repo);
    await service.subscribe({
      accountId: 'acc-1',
      householdId: 'hh-1',
      endpoint: 'https://push.example/sub-1',
      keys: { p256dh: 'key-1', auth: 'auth-1' },
      userAgent: 'Android Chrome',
    });
    await service.subscribe({
      accountId: 'acc-2',
      householdId: 'hh-2',
      endpoint: 'https://push.example/sub-1',
      keys: { p256dh: 'key-2', auth: 'auth-2' },
    });
    expect(repo.records).toHaveLength(1);
    expect(repo.records[0]).toMatchObject({
      accountId: 'acc-2',
      householdId: 'hh-2',
      p256dh: 'key-2',
    });

    await service.unsubscribe('acc-1', 'https://push.example/sub-1');
    expect(repo.records).toHaveLength(1);
    await service.unsubscribe('acc-2', 'https://push.example/sub-1');
    expect(repo.records).toHaveLength(0);
  });

  it('fans out to household subscriptions and drops expired endpoints', async () => {
    const repo = memoryRepo([
      {
        id: 'sub-1',
        accountId: 'acc-1',
        householdId: 'hh-1',
        endpoint: 'https://push.example/ok',
        p256dh: 'key-ok',
        auth: 'auth-ok',
      },
      {
        id: 'sub-2',
        accountId: 'acc-1',
        householdId: 'hh-1',
        endpoint: 'https://push.example/gone',
        p256dh: 'key-gone',
        auth: 'auth-gone',
      },
    ]);
    sendNotificationMock.mockImplementation(
      async (subscription: { endpoint: string }) => {
        if (subscription.endpoint.endsWith('/gone')) {
          throw Object.assign(new Error('Gone'), { statusCode: 410 });
        }
        return { statusCode: 201, body: '' };
      },
    );
    const service = makeService(repo);
    await service.sendForNotification({
      notification: makeNotification(),
      household: makeHousehold(),
      now: new Date('2026-12-23T02:00:00Z'),
    });

    expect(sendNotificationMock).toHaveBeenCalledTimes(2);
    const [subscription, payload, options] = sendNotificationMock.mock.calls[0];
    expect(subscription).toEqual({
      endpoint: 'https://push.example/ok',
      keys: { p256dh: 'key-ok', auth: 'auth-ok' },
    });
    expect(JSON.parse(payload)).toMatchObject({
      notificationId: 'noti-1',
      url: '/home?taskId=task-1',
    });
    expect(options).toMatchObject({
      TTL: 86_400,
      urgency: 'normal',
      vapidDetails: {
        subject: 'mailto:admin@nomo.vn',
        publicKey: 'test-public-key',
        privateKey: 'test-private-key',
      },
    });
    expect(repo.records.map((item) => item.id)).toEqual(['sub-1']);
  });

  it('skips push during quiet hours unless safety alert', async () => {
    const repo = memoryRepo([
      {
        id: 'sub-1',
        accountId: 'acc-1',
        householdId: 'hh-1',
        endpoint: 'https://push.example/ok',
        p256dh: 'key-ok',
        auth: 'auth-ok',
      },
    ]);
    const service = makeService(repo);
    await service.sendForNotification({
      notification: makeNotification(),
      household: makeHousehold({
        quietHoursStart: '22:00',
        quietHoursEnd: '06:00',
      }),
      now: new Date('2026-12-23T15:30:00Z'),
    });
    expect(sendNotificationMock).not.toHaveBeenCalled();

    await service.sendForNotification({
      notification: makeNotification({
        category: 'SAFETY_ALERT',
        priority: 'HIGH',
      }),
      household: makeHousehold({
        quietHoursStart: '22:00',
        quietHoursEnd: '06:00',
      }),
      now: new Date('2026-12-23T15:30:00Z'),
    });
    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
  });
});
