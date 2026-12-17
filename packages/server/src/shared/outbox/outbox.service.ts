import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { uuidv7 } from '../utils/uuid-v7.js';
import type { OutboxEventInput } from './outbox.types.js';

@Injectable()
export class OutboxService {
  async add(
    tx: Prisma.TransactionClient,
    event: OutboxEventInput,
  ): Promise<void> {
    await tx.outboxEvent.create({
      data: {
        id: uuidv7(),
        type: event.type,
        version: event.version ?? 1,
        aggregateId: event.aggregateId,
        householdId: event.householdId ?? null,
        payload: event.payload as Prisma.InputJsonValue,
      },
    });
  }
}
