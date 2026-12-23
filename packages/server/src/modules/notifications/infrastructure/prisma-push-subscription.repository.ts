import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import type {
  PushSubscriptionRecord,
  PushSubscriptionRepository,
} from '../domain/push-subscription.repository.js';

@Injectable()
export class PrismaPushSubscriptionRepository
  implements PushSubscriptionRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async upsert(input: {
    accountId: string;
    householdId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string | null;
  }): Promise<void> {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: {
        id: uuidv7(),
        accountId: input.accountId,
        householdId: input.householdId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent ?? null,
      },
      update: {
        accountId: input.accountId,
        householdId: input.householdId,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent ?? null,
      },
    });
  }

  async deleteByEndpointForAccount(
    endpoint: string,
    accountId: string,
  ): Promise<number> {
    const result = await this.prisma.pushSubscription.deleteMany({
      where: { endpoint, accountId },
    });
    return result.count;
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { id } });
  }

  listByHousehold(householdId: string): Promise<PushSubscriptionRecord[]> {
    return this.prisma.pushSubscription.findMany({
      where: { householdId },
      select: {
        id: true,
        accountId: true,
        householdId: true,
        endpoint: true,
        p256dh: true,
        auth: true,
      },
    });
  }
}
