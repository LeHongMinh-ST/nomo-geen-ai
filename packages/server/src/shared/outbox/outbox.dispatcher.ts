import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OutboxEvent } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { OutboxHandlers } from './outbox-handlers.js';

const BATCH_SIZE = 20;
const LEASE_MS = 5 * 60 * 1000;

@Injectable()
export class OutboxDispatcher
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(OutboxDispatcher.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly handlers: OutboxHandlers,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get<boolean>('OUTBOX_WORKER_ENABLED')) return;
    const pollMs = this.config.get<number>('OUTBOX_POLL_MS') ?? 1000;
    this.timer = setInterval(() => {
      void this.tick();
    }, pollMs);
    this.timer.unref?.();
    void this.tick();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer ?? undefined);
    this.timer = null;
  }

  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.processBatch();
    } catch (error) {
      this.logger.warn(
        `Outbox round failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 0;
    } finally {
      this.running = false;
    }
  }

  async processBatch(): Promise<number> {
    const now = new Date();
    await this.prisma.outboxEvent.updateMany({
      where: { status: 'PROCESSING', lockedUntil: { lt: now } },
      data: { status: 'PENDING', lockedUntil: null },
    });

    const candidates = await this.prisma.outboxEvent.findMany({
      where: { status: 'PENDING', availableAt: { lte: now } },
      orderBy: { seq: 'asc' },
      take: BATCH_SIZE,
    });

    const concurrency = Math.max(
      1,
      Math.min(this.config.get<number>('OUTBOX_CONCURRENCY') ?? 1, BATCH_SIZE),
    );
    let processed = 0;
    let cursor = 0;
    const workers = Array.from(
      { length: Math.min(concurrency, candidates.length) },
      async () => {
        while (cursor < candidates.length) {
          const candidate = candidates[cursor];
          cursor += 1;
          if (!candidate) continue;
          const claimed = await this.prisma.outboxEvent.updateMany({
            where: { id: candidate.id, status: 'PENDING' },
            data: {
              status: 'PROCESSING',
              lockedUntil: new Date(Date.now() + LEASE_MS),
            },
          });
          if (claimed.count === 0) continue;
          await this.dispatch(candidate);
          processed += 1;
        }
      },
    );
    await Promise.all(workers);
    return processed;
  }

  private async dispatch(event: OutboxEvent): Promise<void> {
    const handlers = this.handlers.of(event.type);
    if (handlers.length === 0) {
      this.logger.warn(
        `No handler for outbox event ${event.type}; marking done`,
      );
      await this.markDone(event.id);
      return;
    }

    try {
      const payload = toRecord(event.payload);
      for (const handler of handlers) {
        await handler({
          id: event.id,
          type: event.type,
          version: event.version,
          aggregateId: event.aggregateId,
          householdId: event.householdId,
          payload,
        });
      }
      await this.markDone(event.id);
    } catch (error) {
      await this.fail(event, error);
    }
  }

  private async markDone(id: string): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        status: 'DONE',
        processedAt: new Date(),
        lockedUntil: null,
        lastError: null,
      },
    });
  }

  private async fail(event: OutboxEvent, error: unknown): Promise<void> {
    const attempts = event.attempts + 1;
    const maxAttempts = this.config.get<number>('OUTBOX_MAX_ATTEMPTS') ?? 8;
    const message =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
        ? error.code
        : error instanceof Error
          ? error.message
          : String(error);
    const dead = attempts >= maxAttempts;
    const delayMs = Math.min(30_000 * 2 ** (attempts - 1), 15 * 60_000);
    await this.prisma.outboxEvent.update({
      where: { id: event.id },
      data: {
        status: dead ? 'DEAD' : 'PENDING',
        attempts,
        availableAt: new Date(Date.now() + delayMs),
        lockedUntil: null,
        lastError: message.slice(0, 1000),
      },
    });
    if (dead) {
      this.logger.error(
        `Outbox event ${event.id} (${event.type}) dead: ${message}`,
      );
    }
  }
}

function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}
