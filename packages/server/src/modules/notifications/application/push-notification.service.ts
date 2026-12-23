import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Household, Notification } from '@prisma/client';
import { sendNotification } from 'web-push';
import {
  buildPushPayload,
  shouldSendPush,
} from '../domain/push-notification.js';
import {
  PUSH_SUBSCRIPTION_REPOSITORY,
  type PushSubscriptionRecord,
  type PushSubscriptionRepository,
} from '../domain/push-subscription.repository.js';

const PUSH_TTL_SECONDS = 24 * 60 * 60;
const PUSH_SEND_TIMEOUT_MS = 10_000;

interface VapidDetails {
  subject: string;
  publicKey: string;
  privateKey: string;
}

@Injectable()
export class PushNotificationService {
  private readonly logger = new Logger(PushNotificationService.name);
  private readonly vapid: VapidDetails | null;

  constructor(
    @Inject(PUSH_SUBSCRIPTION_REPOSITORY)
    private readonly repo: PushSubscriptionRepository,
    config: ConfigService,
  ) {
    const publicKey = config.get<string>('PUSH_VAPID_PUBLIC_KEY')?.trim();
    const privateKey = config.get<string>('PUSH_VAPID_PRIVATE_KEY')?.trim();
    const subject =
      config.get<string>('PUSH_VAPID_SUBJECT')?.trim() ??
      'mailto:admin@nomo.vn';
    this.vapid =
      publicKey && privateKey ? { subject, publicKey, privateKey } : null;
  }

  getPublicConfig(): { enabled: boolean; publicKey: string | null } {
    return {
      enabled: this.vapid !== null,
      publicKey: this.vapid?.publicKey ?? null,
    };
  }

  async subscribe(input: {
    accountId: string;
    householdId: string;
    endpoint: string;
    keys: { p256dh: string; auth: string };
    userAgent?: string;
  }): Promise<{ subscribed: boolean }> {
    await this.repo.upsert({
      accountId: input.accountId,
      householdId: input.householdId,
      endpoint: input.endpoint.trim(),
      p256dh: input.keys.p256dh.trim(),
      auth: input.keys.auth.trim(),
      userAgent: input.userAgent?.trim().slice(0, 255) || null,
    });
    return { subscribed: true };
  }

  async unsubscribe(
    accountId: string,
    endpoint: string,
  ): Promise<{ unsubscribed: boolean }> {
    await this.repo.deleteByEndpointForAccount(endpoint.trim(), accountId);
    return { unsubscribed: true };
  }

  /**
   * Best-effort push fan-out for a newly created in-app notification.
   * Never throws: notification creation/outbox must not fail because a push
   * endpoint is unreachable or the device subscription expired.
   */
  async sendForNotification(input: {
    notification: Notification;
    household: Household;
    now?: Date;
  }): Promise<void> {
    const vapid = this.vapid;
    if (!vapid) return;
    if (
      !shouldSendPush({
        category: input.notification.category,
        priority: input.notification.priority,
        quietHours: input.household,
        now: input.now ?? new Date(),
      })
    ) {
      return;
    }
    try {
      const subscriptions = await this.repo.listByHousehold(
        input.notification.householdId,
      );
      if (subscriptions.length === 0) return;
      const payload = JSON.stringify(buildPushPayload(input.notification));
      const urgency =
        input.notification.priority === 'URGENT' ||
        input.notification.priority === 'HIGH'
          ? 'high'
          : 'normal';
      await Promise.all(
        subscriptions.map((subscription) =>
          this.sendOne(subscription, payload, urgency, vapid),
        ),
      );
    } catch (error) {
      this.logger.warn(
        `Web Push fan-out failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async sendOne(
    subscription: PushSubscriptionRecord,
    payload: string,
    urgency: 'normal' | 'high',
    vapid: VapidDetails,
  ): Promise<void> {
    try {
      await sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        {
          TTL: PUSH_TTL_SECONDS,
          urgency,
          timeout: PUSH_SEND_TIMEOUT_MS,
          vapidDetails: vapid,
        },
      );
    } catch (error) {
      const statusCode =
        typeof error === 'object' &&
        error !== null &&
        'statusCode' in error &&
        typeof error.statusCode === 'number'
          ? error.statusCode
          : undefined;
      if (statusCode === 404 || statusCode === 410) {
        await this.repo.deleteById(subscription.id).catch(() => undefined);
        return;
      }
      this.logger.warn(
        `Web Push delivery failed (${statusCode ?? 'network'}): ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
