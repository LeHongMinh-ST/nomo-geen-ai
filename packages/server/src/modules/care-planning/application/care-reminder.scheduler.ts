import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Household, Prisma } from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import {
  dateStringToUtcDate,
  toVietnamDateString,
  utcDateToDateString,
} from '../../../shared/time/vietnam-time.js';
import {
  isWithinQuietHours,
  toVietnamTimeString,
} from './care-reminder-time.js';

const REMINDER_TYPES = ['care.task.due', 'care.task.overdue'];
const PAGE_SIZE = 500;
const WITH_PLAN = {
  plan: { select: { householdId: true, unitId: true } },
} satisfies Prisma.CareTaskInclude;

type DueTask = Prisma.CareTaskGetPayload<{ include: typeof WITH_PLAN }>;

/** One announcement per task, day and kind. */
function reminderOf(task: DueTask, today: string) {
  const dueDate = utcDateToDateString(task.dueDate);
  const isOverdue = dueDate < today;
  return {
    dueDate,
    isOverdue,
    aggregateId: `${task.id}:${dueDate}:${isOverdue ? 'overdue' : 'due'}`,
  };
}

@Injectable()
export class CareReminderScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(CareReminderScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private pending = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly config: ConfigService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get<boolean>('CARE_REMINDER_ENABLED')) return;
    const pollMs =
      (this.config.get<number>('CARE_REMINDER_POLL_SECONDS') ?? 60) * 1000;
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

  async tick() {
    if (this.running) {
      this.pending = true;
      return { scanned: 0, markedOverdue: 0, emitted: 0, skipped: 0 };
    }
    this.running = true;
    try {
      return await this.runOnce();
    } catch (error) {
      this.logger.warn(
        `Care reminder round failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { scanned: 0, markedOverdue: 0, emitted: 0, skipped: 0 };
    } finally {
      this.running = false;
      if (this.pending) {
        this.pending = false;
        void this.tick();
      }
    }
  }

  private async runOnce() {
    const now = this.clock.now();
    const today = toVietnamDateString(now);
    const timeNow = toVietnamTimeString(now);
    const households = new Map<string, Household | null>();
    let scanned = 0;
    let markedOverdue = 0;
    let emitted = 0;
    let skipped = 0;

    // Yesterday's feeding is not owed today: the next turn takes its place.
    await this.prisma.careTask.updateMany({
      where: {
        status: { in: ['PENDING', 'OVERDUE'] },
        expiresOn: { lte: dateStringToUtcDate(today) },
      },
      data: {
        status: 'SKIPPED',
        skippedReason: 'Đã đến lượt sau',
        version: { increment: 1 },
      },
    });

    for await (const { task, announced } of this.dueTasks(today)) {
      scanned += 1;
      const { dueDate, isOverdue, aggregateId } = reminderOf(task, today);
      if (isOverdue && task.status === 'PENDING') {
        const updated = await this.prisma.careTask.updateMany({
          where: { id: task.id, status: 'PENDING' },
          data: { status: 'OVERDUE', version: { increment: 1 } },
        });
        markedOverdue += updated.count;
      }
      const householdId = task.plan.householdId;
      if (!households.has(householdId)) {
        households.set(
          householdId,
          await this.prisma.household.findUnique({
            where: { id: householdId },
          }),
        );
      }
      const household = households.get(householdId);
      if (household?.status !== 'ACTIVE') {
        skipped += 1;
        continue;
      }
      // Safety-required tasks must still raise SAFETY_ALERT even when normal
      // household reminders are disabled or inside quiet hours.
      if (
        !task.safetyRequired &&
        (!household.reminderEnabled ||
          isWithinQuietHours(
            now,
            household.quietHoursStart,
            household.quietHoursEnd,
          ))
      ) {
        skipped += 1;
        continue;
      }
      // "Tưới lúc 17:00" is not due in the morning; a later round picks it up.
      if (!isOverdue && task.dueTime && task.dueTime > timeNow) {
        skipped += 1;
        continue;
      }
      if (announced) {
        skipped += 1;
        continue;
      }
      const eventType = isOverdue ? 'care.task.overdue' : 'care.task.due';
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const raced = await tx.outboxEvent.findFirst({
            where: { aggregateId, type: eventType },
          });
          if (raced) return false;
          await this.outbox.add(tx, {
            type: eventType,
            aggregateId,
            householdId,
            payload: {
              taskId: task.id,
              planId: task.planId,
              unitId: task.unitId,
              householdId,
              title: task.title,
              taskType: task.taskType,
              dueDate,
              dueTime: task.dueTime,
              safetyRequired: task.safetyRequired,
              status: isOverdue ? 'OVERDUE' : 'PENDING',
            },
          });
          return true;
        });
        if (created) emitted += 1;
        else skipped += 1;
      } catch (error) {
        skipped += 1;
        this.logger.warn(
          `Care reminder emit failed for task ${task.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return {
      scanned,
      markedOverdue,
      emitted,
      skipped,
    };
  }

  /**
   * Every open task that is due, a page at a time. Overdue work nobody closes
   * stays in this list for good, so a single capped query would hide new work.
   */
  private async *dueTasks(today: string) {
    let after: string | undefined;
    while (true) {
      const page: DueTask[] = await this.prisma.careTask.findMany({
        where: {
          status: { in: ['PENDING', 'OVERDUE'] },
          dueDate: { lte: dateStringToUtcDate(today) },
          plan: { status: 'ACTIVE' },
          ...(after ? { id: { gt: after } } : {}),
        },
        include: WITH_PLAN,
        orderBy: { id: 'asc' },
        take: PAGE_SIZE,
      });
      const events = await this.prisma.outboxEvent.findMany({
        where: {
          aggregateId: {
            in: page.map((task) => reminderOf(task, today).aggregateId),
          },
          type: { in: REMINDER_TYPES },
        },
        select: { aggregateId: true },
      });
      const announced = new Set(events.map((event) => event.aggregateId));
      for (const task of page) {
        yield {
          task,
          announced: announced.has(reminderOf(task, today).aggregateId),
        };
      }
      after = page.at(-1)?.id;
      if (page.length < PAGE_SIZE) return;
    }
  }
}
