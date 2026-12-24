import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Plan, Prisma, Subscription, UsageKind } from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  notFound,
  serviceUnavailable,
} from '../../../shared/errors/domain-error.js';
import {
  dateStringToUtcDate,
  toVietnamDateString,
  utcDateToDateString,
} from '../../../shared/time/vietnam-time.js';
import { currentPeriod } from '../domain/period.js';
import type {
  BillingSnapshot,
  PlanSummary,
  QuotaState,
  TurnCharge,
} from '../domain/quota.types.js';
import { lockHousehold } from './household-lock.js';

type DbClient = PrismaService | Prisma.TransactionClient;

interface PlanContext {
  plan: Plan;
  subscription: Subscription | null;
  period: { start: string; nextStart: string; index: number } | null;
  resetsOn: string | null;
}

export interface ConsumeInput {
  householdId: string;
  kind: UsageKind;
  ref: string;
}

export type ConsumeResult =
  | { allowed: true; charged: boolean }
  | { allowed: false; state: QuotaState; planCode: string };

function vietnamDayStart(date: string): Date {
  return new Date(`${date}T00:00:00+07:00`);
}

function toPlanSummary(plan: Plan): PlanSummary {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description,
    monthlyPriceVnd: plan.monthlyPriceVnd,
    questionLimit: plan.questionLimit,
    scanLimit: plan.scanLimit,
    status: plan.status,
  };
}

function limitOf(plan: Plan, kind: UsageKind): number | null {
  return kind === 'QUESTION' ? plan.questionLimit : plan.scanLimit;
}

@Injectable()
export class QuotaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get enforced(): boolean {
    return this.config.get<boolean>('QUOTA_ENFORCED') === true;
  }

  async consume(
    input: ConsumeInput,
    tx?: Prisma.TransactionClient,
  ): Promise<ConsumeResult> {
    if (!this.enforced) return { allowed: true, charged: false };
    if (tx) return this.consumeIn(tx, input);
    return this.prisma.$transaction((client) => this.consumeIn(client, input));
  }

  /** Read-only quota check for work that should not start when quota is spent. */
  async check(input: ConsumeInput): Promise<ConsumeResult> {
    if (!this.enforced) return { allowed: true, charged: false };
    return this.prisma.$transaction((client) =>
      this.consumeIn(client, input, false),
    );
  }

  private async consumeIn(
    db: Prisma.TransactionClient,
    input: ConsumeInput,
    write = true,
  ): Promise<ConsumeResult> {
    await lockHousehold(db, input.householdId);
    const existing = await db.usageCharge.findUnique({
      where: { kind_ref: { kind: input.kind, ref: input.ref } },
      select: { id: true },
    });
    if (existing) return { allowed: true, charged: false };

    const today = toVietnamDateString(this.clock.now());
    const context = await this.resolvePlanContext(db, input.householdId, today);
    const state = await this.stateFor(
      db,
      input.householdId,
      input.kind,
      today,
      context,
    );
    if (state.limit !== null && state.used >= state.limit) {
      return { allowed: false, state, planCode: context.plan.code };
    }
    if (!write) return { allowed: true, charged: false };
    await db.usageCharge.create({
      data: {
        householdId: input.householdId,
        subscriptionId: context.subscription?.id ?? null,
        kind: input.kind,
        ref: input.ref,
      },
    });
    return { allowed: true, charged: true };
  }

  async refund(
    kind: UsageKind,
    ref: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.usageCharge.deleteMany({ where: { kind, ref } });
  }

  async settle(charge: TurnCharge): Promise<void> {
    if (charge.charged && !charge.answered) {
      await this.refund('QUESTION', charge.ref);
    }
  }

  async snapshot(
    householdId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<BillingSnapshot> {
    const db = tx ?? this.prisma;
    const household = await db.household.findUnique({
      where: { id: householdId },
      select: { id: true },
    });
    if (!household) {
      throw notFound('HOUSEHOLD_NOT_FOUND', 'Không tìm thấy hộ.');
    }
    const today = toVietnamDateString(this.clock.now());
    const context = await this.resolvePlanContext(db, householdId, today);
    const usage = {
      QUESTION: await this.stateFor(
        db,
        householdId,
        'QUESTION',
        today,
        context,
      ),
      SCAN: await this.stateFor(db, householdId, 'SCAN', today, context),
    };
    let paidThrough: string | null = null;
    if (context.subscription) {
      const valid = await db.subscription.findMany({
        where: {
          householdId,
          status: 'ACTIVE',
          expiresOn: { gte: dateStringToUtcDate(today) },
        },
        select: { expiresOn: true },
      });
      for (const item of valid) {
        if (!item.expiresOn) continue;
        const date = utcDateToDateString(item.expiresOn);
        if (!paidThrough || date > paidThrough) paidThrough = date;
      }
    }
    return {
      plan: toPlanSummary(context.plan),
      subscription:
        context.subscription?.startsOn && context.subscription.expiresOn
          ? {
              id: context.subscription.id,
              startsOn: utcDateToDateString(context.subscription.startsOn),
              expiresOn: utcDateToDateString(context.subscription.expiresOn),
            }
          : null,
      paidThrough,
      usage,
    };
  }

  private async resolvePlanContext(
    db: DbClient,
    householdId: string,
    today: string,
  ): Promise<PlanContext> {
    const todayDate = dateStringToUtcDate(today);
    const subscription = await db.subscription.findFirst({
      where: {
        householdId,
        status: 'ACTIVE',
        startsOn: { lte: todayDate },
        expiresOn: { gte: todayDate },
      },
      include: { plan: true },
      orderBy: { startsOn: 'desc' },
    });
    if (subscription) {
      const startsOn = utcDateToDateString(subscription.startsOn as Date);
      const period = currentPeriod(startsOn, today);
      const totalMonths = subscription.months + subscription.carriedMonths;
      let resetsOn: string | null = null;
      if (period.index + 1 < totalMonths) {
        resetsOn = period.nextStart;
      } else {
        const chained = await db.subscription.findFirst({
          where: {
            householdId,
            status: 'ACTIVE',
            startsOn: { gt: subscription.expiresOn as Date },
          },
          orderBy: { startsOn: 'asc' },
          select: { startsOn: true },
        });
        resetsOn = chained?.startsOn
          ? utcDateToDateString(chained.startsOn)
          : null;
      }
      return {
        plan: subscription.plan,
        subscription,
        period,
        resetsOn,
      };
    }
    const free = await db.plan.findUnique({ where: { code: 'FREE' } });
    if (!free) {
      throw serviceUnavailable(
        'FREE_PLAN_MISSING',
        'Chưa cấu hình gói miễn phí.',
      );
    }
    return { plan: free, subscription: null, period: null, resetsOn: null };
  }

  private async stateFor(
    db: DbClient,
    householdId: string,
    kind: UsageKind,
    today: string,
    provided?: PlanContext,
  ): Promise<QuotaState> {
    const context =
      provided ?? (await this.resolvePlanContext(db, householdId, today));
    const limit = limitOf(context.plan, kind);
    const used =
      context.subscription && context.period
        ? await db.usageCharge.count({
            where: {
              householdId,
              kind,
              subscriptionId: context.subscription.id,
              createdAt: {
                gte: vietnamDayStart(context.period.start),
                lt: vietnamDayStart(context.period.nextStart),
              },
            },
          })
        : await db.usageCharge.count({
            where: { householdId, kind, subscriptionId: null },
          });
    return {
      kind,
      used,
      limit,
      resetsOn: context.resetsOn,
    };
  }
}
