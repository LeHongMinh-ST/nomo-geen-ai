import { Inject, Injectable } from '@nestjs/common';
import type {
  Plan,
  Prisma,
  Subscription,
  SubscriptionStatus,
} from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import {
  dateStringToUtcDate,
  isValidDateString,
  toVietnamDateString,
  utcDateToDateString,
} from '../../../shared/time/vietnam-time.js';
import { expiresOnOf } from '../domain/period.js';
import type { BillingSnapshot } from '../domain/quota.types.js';
import {
  startPreview as computeStartPreview,
  type StartPreview as StartPreviewResult,
} from '../domain/subscription-rules.js';
import { lockHousehold } from './household-lock.js';
import { QuotaService } from './quota.service.js';

export interface CreateSubscriptionRequestInput {
  planId: string;
  months: number;
}

export interface ApproveSubscriptionInput {
  planId: string;
  months: number;
  priceVnd: number;
  amountVnd: number;
  note?: string;
}

export type AssignSubscriptionMode = 'CUSTOM' | 'EXTEND';

export interface AssignSubscriptionInput {
  planId: string;
  months: number;
  amountVnd: number;
  note?: string;
  startsOn?: string;
  mode?: AssignSubscriptionMode;
}

export interface SubscriptionAdminView {
  id: string;
  householdId: string;
  planId: string;
  planName: string;
  planCode: string;
  months: number;
  carriedMonths: number;
  priceVnd: number;
  amountVnd: number | null;
  status: SubscriptionStatus;
  startsOn: string | null;
  expiresOn: string | null;
  note: string | null;
  decidedAt: string | null;
  cancelNote: string | null;
  canceledAt: string | null;
  createdAt: string;
}

export interface HouseholdSubscriptionResult {
  id: string;
  planId: string;
  planName: string;
  months: number;
  priceVnd: number;
  status: SubscriptionStatus;
  createdAt: string;
}

function requireMonths(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 12) {
    throw badRequest('INVALID_MONTHS', 'Số tháng phải từ 1 đến 12.');
  }
}

function requireNonNegativeAmount(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw badRequest('INVALID_AMOUNT', `${field} phải là số nguyên không âm.`);
  }
}

function requireNote(value: string | undefined): string {
  const note = value?.trim();
  if (!note) {
    throw badRequest('NOTE_REQUIRED', 'Cần ghi rõ lý do.');
  }
  return note;
}

function optionalNote(value: string | undefined): string | null {
  const note = value?.trim();
  return note ? note : null;
}

function dateOf(value: Date | null): string | null {
  return value ? utcDateToDateString(value) : null;
}

function toAdminView(sub: Subscription, plan?: Plan): SubscriptionAdminView {
  return {
    id: sub.id,
    householdId: sub.householdId,
    planId: sub.planId,
    planName: plan?.name ?? '',
    planCode: plan?.code ?? '',
    months: sub.months,
    carriedMonths: sub.carriedMonths,
    priceVnd: sub.priceVnd,
    amountVnd: sub.amountVnd,
    status: sub.status,
    startsOn: dateOf(sub.startsOn),
    expiresOn: dateOf(sub.expiresOn),
    note: sub.note,
    decidedAt: sub.decidedAt?.toISOString() ?? null,
    cancelNote: sub.cancelNote,
    canceledAt: sub.canceledAt?.toISOString() ?? null,
    createdAt: sub.createdAt.toISOString(),
  };
}

function toHouseholdResult(
  sub: Subscription,
  plan: Plan,
): HouseholdSubscriptionResult {
  return {
    id: sub.id,
    planId: sub.planId,
    planName: plan.name,
    months: sub.months,
    priceVnd: sub.priceVnd,
    status: sub.status,
    createdAt: sub.createdAt.toISOString(),
  };
}

@Injectable()
export class SubscriptionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quota: QuotaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * The only place that decides when a paid subscription starts. Both the
   * purchase preview and approve/assign call it.
   */
  async startPreview(
    householdId: string,
    plan: Plan,
    options?: {
      tx?: Prisma.TransactionClient;
      today?: string;
      snapshot?: BillingSnapshot;
    },
  ): Promise<StartPreviewResult> {
    const db = options?.tx ?? this.prisma;
    const today = options?.today ?? toVietnamDateString(this.clock.now());
    const todayDate = dateStringToUtcDate(today);
    const active = await db.subscription.findMany({
      where: {
        householdId,
        status: 'ACTIVE',
        expiresOn: { gte: todayDate },
      },
      select: {
        id: true,
        planId: true,
        months: true,
        carriedMonths: true,
        startsOn: true,
        expiresOn: true,
      },
      orderBy: { startsOn: 'asc' },
    });
    const snapshot =
      options?.snapshot ??
      (await this.quota.snapshot(householdId, options?.tx));
    return computeStartPreview({
      today,
      targetPlanId: plan.id,
      usage: snapshot.usage,
      subscriptions: active.flatMap((sub) =>
        sub.startsOn && sub.expiresOn
          ? [
              {
                id: sub.id,
                planId: sub.planId,
                months: sub.months,
                carriedMonths: sub.carriedMonths,
                startsOn: utcDateToDateString(sub.startsOn),
                expiresOn: utcDateToDateString(sub.expiresOn),
              },
            ]
          : [],
      ),
    });
  }

  listPurchasablePlans(): Promise<Plan[]> {
    return this.prisma.plan.findMany({
      where: { status: 'ACTIVE', code: { not: 'FREE' } },
      orderBy: { monthlyPriceVnd: 'asc' },
    });
  }

  async request(
    householdId: string,
    input: CreateSubscriptionRequestInput,
  ): Promise<HouseholdSubscriptionResult> {
    requireMonths(input.months);
    return this.prisma.$transaction(async (tx) => {
      await lockHousehold(tx, householdId);
      const plan = await tx.plan.findUnique({ where: { id: input.planId } });
      if (!plan) {
        throw notFound('PLAN_NOT_FOUND', 'Không tìm thấy gói.');
      }
      if (plan.status !== 'ACTIVE' || plan.code === 'FREE') {
        throw conflict('PLAN_NOT_FOR_SALE', 'Gói này không còn được bán.');
      }
      const priceVnd = plan.monthlyPriceVnd * input.months;
      const existing = await tx.subscription.findFirst({
        where: { householdId, status: 'PENDING' },
      });
      if (existing) {
        const updated = await tx.subscription.update({
          where: { id: existing.id },
          data: {
            planId: plan.id,
            months: input.months,
            priceVnd,
            createdAt: this.clock.now(),
          },
        });
        return toHouseholdResult(updated, plan);
      }
      const created = await tx.subscription.create({
        data: {
          householdId,
          planId: plan.id,
          months: input.months,
          priceVnd,
          status: 'PENDING',
        },
      });
      return toHouseholdResult(created, plan);
    });
  }

  async approve(
    subscriptionId: string,
    adminId: string,
    input: ApproveSubscriptionInput,
  ): Promise<SubscriptionAdminView> {
    requireMonths(input.months);
    requireNonNegativeAmount(input.priceVnd, 'priceVnd');
    requireNonNegativeAmount(input.amountVnd, 'amountVnd');
    return this.prisma.$transaction(async (tx) => {
      const initial = await tx.subscription.findUnique({
        where: { id: subscriptionId },
      });
      if (!initial) {
        throw notFound(
          'SUBSCRIPTION_NOT_FOUND',
          'Không tìm thấy yêu cầu thuê bao.',
        );
      }
      await lockHousehold(tx, initial.householdId);
      const sub = await tx.subscription.findUnique({
        where: { id: subscriptionId },
      });
      if (!sub) {
        throw notFound(
          'SUBSCRIPTION_NOT_FOUND',
          'Không tìm thấy yêu cầu thuê bao.',
        );
      }
      if (sub.status !== 'PENDING') {
        throw conflict(
          'SUBSCRIPTION_NOT_PENDING',
          'Yêu cầu này đã được xử lý.',
        );
      }
      if (
        sub.planId !== input.planId ||
        sub.months !== input.months ||
        sub.priceVnd !== input.priceVnd
      ) {
        throw conflict(
          'SUBSCRIPTION_CHANGED',
          'Yêu cầu vừa được thay đổi. Vui lòng kiểm tra lại.',
        );
      }
      const plan = await tx.plan.findUnique({ where: { id: sub.planId } });
      if (!plan) {
        throw notFound('PLAN_NOT_FOUND', 'Không tìm thấy gói.');
      }
      if (plan.status !== 'ACTIVE' || plan.code === 'FREE') {
        throw conflict('PLAN_NOT_FOR_SALE', 'Gói này không còn được bán.');
      }
      const now = this.clock.now();
      const today = toVietnamDateString(now);
      const preview = await this.startPreview(sub.householdId, plan, {
        tx,
        today,
      });
      if (preview.dropsCurrentPlan) {
        await this.cancelActiveSubscriptions(
          tx,
          sub.householdId,
          today,
          now,
          'Đã thay bằng thuê bao mới.',
        );
      }
      const expiresOn = expiresOnOf(
        preview.startsOn,
        sub.months,
        preview.carriedMonths,
      );
      const updated = await tx.subscription.update({
        where: { id: sub.id },
        data: {
          status: 'ACTIVE',
          carriedMonths: preview.carriedMonths,
          startsOn: dateStringToUtcDate(preview.startsOn),
          expiresOn: dateStringToUtcDate(expiresOn),
          amountVnd: input.amountVnd,
          note: optionalNote(input.note),
          decidedById: adminId,
          decidedAt: now,
        },
      });
      return toAdminView(updated, plan);
    });
  }

  async reject(
    subscriptionId: string,
    adminId: string,
    input: { note?: string },
  ): Promise<SubscriptionAdminView> {
    const note = requireNote(input.note);
    return this.prisma.$transaction(async (tx) => {
      const initial = await tx.subscription.findUnique({
        where: { id: subscriptionId },
      });
      if (!initial) {
        throw notFound(
          'SUBSCRIPTION_NOT_FOUND',
          'Không tìm thấy yêu cầu thuê bao.',
        );
      }
      await lockHousehold(tx, initial.householdId);
      const sub = await tx.subscription.findUnique({
        where: { id: subscriptionId },
        include: { plan: true },
      });
      if (!sub) {
        throw notFound(
          'SUBSCRIPTION_NOT_FOUND',
          'Không tìm thấy yêu cầu thuê bao.',
        );
      }
      if (sub.status !== 'PENDING') {
        throw conflict(
          'SUBSCRIPTION_NOT_PENDING',
          'Yêu cầu này đã được xử lý.',
        );
      }
      const updated = await tx.subscription.update({
        where: { id: sub.id },
        data: {
          status: 'REJECTED',
          note,
          decidedById: adminId,
          decidedAt: this.clock.now(),
        },
      });
      return toAdminView(updated, sub.plan);
    });
  }

  async cancel(
    subscriptionId: string,
    adminId: string,
    input: { note?: string },
  ): Promise<SubscriptionAdminView> {
    const note = requireNote(input.note);
    return this.prisma.$transaction(async (tx) => {
      const initial = await tx.subscription.findUnique({
        where: { id: subscriptionId },
      });
      if (!initial) {
        throw notFound('SUBSCRIPTION_NOT_FOUND', 'Không tìm thấy thuê bao.');
      }
      await lockHousehold(tx, initial.householdId);
      const sub = await tx.subscription.findUnique({
        where: { id: subscriptionId },
        include: { plan: true },
      });
      if (!sub) {
        throw notFound('SUBSCRIPTION_NOT_FOUND', 'Không tìm thấy thuê bao.');
      }
      const now = this.clock.now();
      const today = toVietnamDateString(now);
      if (
        sub.status !== 'ACTIVE' ||
        !sub.expiresOn ||
        sub.expiresOn < dateStringToUtcDate(today)
      ) {
        throw conflict(
          'SUBSCRIPTION_NOT_ACTIVE',
          'Thuê bao không còn đang dùng.',
        );
      }
      const updated = await tx.subscription.update({
        where: { id: sub.id },
        data: {
          status: 'CANCELED',
          cancelNote: note,
          canceledById: adminId,
          canceledAt: now,
        },
      });
      await tx.subscription.updateMany({
        where: {
          householdId: sub.householdId,
          status: 'ACTIVE',
          id: { not: sub.id },
          startsOn: { gt: sub.expiresOn },
        },
        data: {
          status: 'CANCELED',
          cancelNote: note,
          canceledById: adminId,
          canceledAt: now,
        },
      });
      return toAdminView(updated, sub.plan);
    });
  }

  async assign(
    householdId: string,
    adminId: string,
    input: AssignSubscriptionInput,
  ): Promise<SubscriptionAdminView> {
    requireMonths(input.months);
    requireNonNegativeAmount(input.amountVnd, 'amountVnd');
    if (input.startsOn !== undefined && !isValidDateString(input.startsOn)) {
      throw badRequest(
        'INVALID_START_DATE',
        'Ngày bắt đầu phải là ngày hợp lệ theo dạng YYYY-MM-DD.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      await lockHousehold(tx, householdId);
      await this.assertNoPendingRequest(tx, householdId);
      const plan = await this.requirePaidPlan(tx, input.planId);
      const now = this.clock.now();
      const today = toVietnamDateString(now);
      if (input.mode === 'EXTEND') {
        return this.extendCurrent(
          tx,
          householdId,
          plan,
          adminId,
          input,
          now,
          today,
        );
      }
      const preview = await this.startPreview(householdId, plan, {
        tx,
        today,
      });
      const startsOn = input.startsOn ?? preview.startsOn;
      const usesPreview =
        input.startsOn === undefined || input.startsOn === preview.startsOn;
      const carriedMonths = usesPreview ? preview.carriedMonths : 0;
      const expiresOn = expiresOnOf(startsOn, input.months, carriedMonths);
      if (usesPreview) {
        if (preview.dropsCurrentPlan) {
          await this.cancelActiveSubscriptions(
            tx,
            householdId,
            today,
            now,
            'Đã thay bằng thuê bao mới.',
          );
        }
      } else if (startsOn <= today) {
        await this.cancelActiveSubscriptions(
          tx,
          householdId,
          today,
          now,
          'Đã thay bằng thuê bao mới.',
        );
      } else {
        await this.assertNoOverlap(tx, householdId, startsOn, expiresOn);
      }
      const created = await tx.subscription.create({
        data: {
          householdId,
          planId: plan.id,
          months: input.months,
          carriedMonths,
          priceVnd: plan.monthlyPriceVnd * input.months,
          amountVnd: input.amountVnd,
          status: 'ACTIVE',
          startsOn: dateStringToUtcDate(startsOn),
          expiresOn: dateStringToUtcDate(expiresOn),
          note: optionalNote(input.note),
          decidedById: adminId,
          decidedAt: now,
        },
      });
      return toAdminView(created, plan);
    });
  }

  private async assertNoPendingRequest(
    tx: Prisma.TransactionClient,
    householdId: string,
  ): Promise<void> {
    const pending = await tx.subscription.findFirst({
      where: { householdId, status: 'PENDING' },
      select: { id: true },
    });
    if (pending) {
      throw conflict('HOUSEHOLD_HAS_PENDING', 'Hộ đang có yêu cầu chờ duyệt.');
    }
  }

  private async requirePaidPlan(
    tx: Prisma.TransactionClient,
    planId: string,
  ): Promise<Plan> {
    const plan = await tx.plan.findUnique({ where: { id: planId } });
    if (!plan) {
      throw notFound('PLAN_NOT_FOUND', 'Không tìm thấy gói.');
    }
    if (plan.status !== 'ACTIVE' || plan.code === 'FREE') {
      throw conflict('PLAN_NOT_FOR_SALE', 'Gói này không còn được bán.');
    }
    return plan;
  }

  private async extendCurrent(
    tx: Prisma.TransactionClient,
    householdId: string,
    plan: Plan,
    adminId: string,
    input: AssignSubscriptionInput,
    now: Date,
    today: string,
  ): Promise<SubscriptionAdminView> {
    const todayDate = dateStringToUtcDate(today);
    const active = await tx.subscription.findFirst({
      where: {
        householdId,
        status: 'ACTIVE',
        startsOn: { lte: todayDate },
        expiresOn: { gte: todayDate },
      },
      orderBy: { startsOn: 'desc' },
    });
    if (!active) {
      throw conflict(
        'NO_ACTIVE_SUBSCRIPTION',
        'Hộ chưa có thuê bao đang dùng để mua thêm.',
      );
    }
    if (active.planId !== plan.id) {
      throw conflict(
        'EXTEND_PLAN_MISMATCH',
        'Chỉ có thể mua thêm cho gói đang dùng.',
      );
    }
    const totalMonths = active.months + input.months;
    if (totalMonths > 12) {
      throw badRequest(
        'INVALID_MONTHS',
        'Tổng số tháng của một thuê bao không vượt quá 12.',
      );
    }
    const startsOn = utcDateToDateString(active.startsOn as Date);
    const expiresOn = expiresOnOf(startsOn, totalMonths, active.carriedMonths);
    const overlapping = await tx.subscription.findMany({
      where: {
        householdId,
        status: 'ACTIVE',
        id: { not: active.id },
      },
      select: { startsOn: true, expiresOn: true },
    });
    if (
      overlapping.some(
        (other) =>
          other.startsOn &&
          other.expiresOn &&
          utcDateToDateString(other.startsOn) <= expiresOn &&
          utcDateToDateString(other.expiresOn) >= startsOn,
      )
    ) {
      throw conflict(
        'SUBSCRIPTION_OVERLAP',
        'Thời hạn thuê bao mới bị trùng với thuê bao hiện có.',
      );
    }
    const updated = await tx.subscription.update({
      where: { id: active.id },
      data: {
        months: totalMonths,
        priceVnd: active.priceVnd + plan.monthlyPriceVnd * input.months,
        amountVnd:
          active.amountVnd === null
            ? input.amountVnd
            : active.amountVnd + input.amountVnd,
        expiresOn: dateStringToUtcDate(expiresOn),
        note: optionalNote(input.note) ?? active.note,
        decidedById: adminId,
        decidedAt: now,
      },
    });
    return toAdminView(updated, plan);
  }

  private async assertNoOverlap(
    tx: Prisma.TransactionClient,
    householdId: string,
    startsOn: string,
    expiresOn: string,
  ): Promise<void> {
    const active = await tx.subscription.findMany({
      where: { householdId, status: 'ACTIVE' },
      select: { startsOn: true, expiresOn: true },
    });
    const overlaps = active.some(
      (other) =>
        other.startsOn &&
        other.expiresOn &&
        utcDateToDateString(other.startsOn) <= expiresOn &&
        utcDateToDateString(other.expiresOn) >= startsOn,
    );
    if (overlaps) {
      throw conflict(
        'SUBSCRIPTION_OVERLAP',
        'Thời hạn thuê bao mới bị trùng với thuê bao hiện có.',
      );
    }
  }

  async pendingFor(householdId: string): Promise<{
    planId: string;
    planName: string;
    months: number;
    createdAt: string;
  } | null> {
    const pending = await this.prisma.subscription.findFirst({
      where: { householdId, status: 'PENDING' },
      include: { plan: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    if (!pending) return null;
    return {
      planId: pending.planId,
      planName: pending.plan.name,
      months: pending.months,
      createdAt: pending.createdAt.toISOString(),
    };
  }

  async lastDecisionFor(householdId: string): Promise<{
    status: 'REJECTED' | 'CANCELED';
    note: string | null;
    decidedAt: string;
  } | null> {
    const subscriptions = await this.prisma.subscription.findMany({
      where: { householdId },
      select: {
        status: true,
        note: true,
        decidedAt: true,
        cancelNote: true,
        canceledById: true,
        canceledAt: true,
        createdAt: true,
      },
    });
    type DecisionEvent =
      | { at: Date; kind: 'REJECTED' | 'CANCELED'; note: string | null }
      | { at: Date; kind: 'OTHER' };
    const events: DecisionEvent[] = [];
    for (const sub of subscriptions) {
      events.push({ at: sub.createdAt, kind: 'OTHER' });
      if (sub.decidedAt) {
        events.push(
          sub.status === 'REJECTED'
            ? { at: sub.decidedAt, kind: 'REJECTED', note: sub.note }
            : { at: sub.decidedAt, kind: 'OTHER' },
        );
      }
      if (sub.canceledAt) {
        events.push(
          sub.canceledById
            ? {
                at: sub.canceledAt,
                kind: 'CANCELED',
                note: sub.cancelNote,
              }
            : { at: sub.canceledAt, kind: 'OTHER' },
        );
      }
    }
    events.sort(
      (a, b) =>
        b.at.getTime() - a.at.getTime() ||
        Number(a.kind === 'OTHER') - Number(b.kind === 'OTHER'),
    );
    const latest = events[0];
    if (!latest) return null;
    if (latest.kind === 'OTHER') return null;
    return {
      status: latest.kind,
      note: latest.note,
      decidedAt: latest.at.toISOString(),
    };
  }

  private async cancelActiveSubscriptions(
    tx: Prisma.TransactionClient,
    householdId: string,
    today: string,
    now: Date,
    note: string,
  ): Promise<void> {
    await tx.subscription.updateMany({
      where: {
        householdId,
        status: 'ACTIVE',
        expiresOn: { gte: dateStringToUtcDate(today) },
      },
      data: {
        status: 'CANCELED',
        cancelNote: note,
        canceledById: null,
        canceledAt: now,
      },
    });
  }
}
