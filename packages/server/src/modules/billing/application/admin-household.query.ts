import { Inject, Injectable } from '@nestjs/common';
import type {
  Plan,
  Prisma,
  Subscription,
  SubscriptionStatus,
} from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
  toVietnamDateString,
  utcDateToDateString,
} from '../../../shared/time/vietnam-time.js';
import { transferContentOf } from '../domain/transfer-content.js';
import { QuotaService } from './quota.service.js';
import { SubscriptionService } from './subscription.service.js';

export const SUBSCRIPTION_VIEWS = ['pending', 'active', 'attention'] as const;
export type SubscriptionView = (typeof SUBSCRIPTION_VIEWS)[number];
const ATTENTION_WINDOW_DAYS = 14;

export interface AdminListSubscriptionsInput {
  view?: string;
  planId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface AdminListHouseholdsInput {
  search?: string;
  page?: number;
  limit?: number;
}

interface OwnerContact {
  email: string | null;
  phone: string | null;
}

interface HouseholdBrief extends OwnerContact {
  id: string;
  displayName: string;
  loginIdentifier: string;
}

function contactOf(loginIdentifier: string): OwnerContact {
  const value = loginIdentifier.trim();
  if (value.includes('@')) return { email: value.toLowerCase(), phone: null };
  const digits = value.replace(/\D/g, '');
  return { email: null, phone: digits || value };
}

interface SubscriptionRecord extends Subscription {
  plan: Plan;
  household: HouseholdBrief;
}

export interface AdminSubscriptionItem {
  id: string;
  householdId: string;
  household: HouseholdBrief;
  transferContent: string;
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
  lastApproved: { decidedAt: string; amountVnd: number | null } | null;
}

function parsePagination(
  page?: number,
  limit?: number,
): {
  page: number;
  limit: number;
  skip: number;
} {
  const safePage = page ?? 1;
  const safeLimit = limit ?? 10;
  if (!Number.isInteger(safePage) || safePage < 1) {
    throw badRequest('INVALID_PAGE', 'Trang phải là số nguyên dương.');
  }
  if (!Number.isInteger(safeLimit) || safeLimit < 1 || safeLimit > 50) {
    throw badRequest('INVALID_LIMIT', 'Giới hạn mỗi trang từ 1 đến 50.');
  }
  return {
    page: safePage,
    limit: safeLimit,
    skip: (safePage - 1) * safeLimit,
  };
}

function subscriptionItemOf(
  sub: SubscriptionRecord,
  lastApproved: AdminSubscriptionItem['lastApproved'] = null,
): AdminSubscriptionItem {
  return {
    id: sub.id,
    householdId: sub.householdId,
    household: sub.household,
    transferContent: transferContentOf(sub.householdId),
    planId: sub.planId,
    planName: sub.plan.name,
    planCode: sub.plan.code,
    months: sub.months,
    carriedMonths: sub.carriedMonths,
    priceVnd: sub.priceVnd,
    amountVnd: sub.amountVnd,
    status: sub.status,
    startsOn: sub.startsOn ? utcDateToDateString(sub.startsOn) : null,
    expiresOn: sub.expiresOn ? utcDateToDateString(sub.expiresOn) : null,
    note: sub.note,
    decidedAt: sub.decidedAt?.toISOString() ?? null,
    cancelNote: sub.cancelNote,
    canceledAt: sub.canceledAt?.toISOString() ?? null,
    createdAt: sub.createdAt.toISOString(),
    lastApproved,
  };
}

@Injectable()
export class AdminBillingQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quota: QuotaService,
    private readonly subscriptions: SubscriptionService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async listSubscriptions(input: AdminListSubscriptionsInput) {
    const view = (input.view ?? 'pending') as SubscriptionView;
    if (!SUBSCRIPTION_VIEWS.includes(view)) {
      throw badRequest('INVALID_VIEW', 'Chế độ xem không hợp lệ.');
    }
    const { page, limit, skip } = parsePagination(input.page, input.limit);
    const search = input.search?.trim() || undefined;
    const householdIds = search
      ? await this.findHouseholdIds(search)
      : undefined;
    const now = this.clock.now();
    const today = toVietnamDateString(now);
    const todayDate = dateStringToUtcDate(today);
    const subscriptionWhere = {
      ...(input.planId ? { planId: input.planId } : {}),
      ...(householdIds ? { householdId: { in: householdIds } } : {}),
    } satisfies Prisma.SubscriptionWhereInput;

    const pendingWhere: Prisma.SubscriptionWhereInput = {
      ...subscriptionWhere,
      status: 'PENDING',
    };
    const activeWhere: Prisma.SubscriptionWhereInput = {
      ...subscriptionWhere,
      status: 'ACTIVE',
      startsOn: { lte: todayDate },
      expiresOn: { gte: todayDate },
    };
    const [pendingCount, activeCount, attentionAll] = await Promise.all([
      this.prisma.subscription.count({ where: pendingWhere }),
      this.prisma.subscription.count({ where: activeWhere }),
      this.attentionSubscriptions(today, input.planId, householdIds),
    ]);
    const counts = {
      pending: pendingCount,
      active: activeCount,
      attention: attentionAll.length,
    };

    if (view === 'attention') {
      const pageItems = attentionAll.slice(skip, skip + limit);
      return {
        items: pageItems,
        page,
        limit,
        total: attentionAll.length,
        counts,
      };
    }

    const where = view === 'pending' ? pendingWhere : activeWhere;
    const [total, rows] = await Promise.all([
      this.prisma.subscription.count({ where }),
      this.prisma.subscription.findMany({
        where,
        include: {
          plan: true,
          household: {
            select: {
              id: true,
              displayName: true,
              owner: { select: { loginIdentifier: true } },
            },
          },
        },
        orderBy:
          view === 'pending' ? { createdAt: 'desc' } : { expiresOn: 'asc' },
        skip,
        take: limit,
      }),
    ]);
    const items = rows.map((row) => this.toRecord(row));
    const lastApproved =
      view === 'pending'
        ? await this.lastApprovedByHousehold(
            items.map((item) => item.householdId),
          )
        : new Map();
    return {
      items: items.map((item) =>
        subscriptionItemOf(item, lastApproved.get(item.householdId) ?? null),
      ),
      page,
      limit,
      total,
      counts,
    };
  }

  async listHouseholds(input: AdminListHouseholdsInput) {
    const { page, limit, skip } = parsePagination(input.page, input.limit);
    const search = input.search?.trim() || undefined;
    const matchingIds = search
      ? await this.findHouseholdIds(search)
      : undefined;
    const where: Prisma.HouseholdWhereInput = matchingIds
      ? { id: { in: matchingIds } }
      : {};
    const [total, households] = await Promise.all([
      this.prisma.household.count({ where }),
      this.prisma.household.findMany({
        where,
        select: {
          id: true,
          displayName: true,
          owner: { select: { loginIdentifier: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);
    const items = await Promise.all(
      households.map(async (household) => {
        const snapshot = await this.quota.snapshot(household.id);
        return {
          id: household.id,
          displayName: household.displayName,
          loginIdentifier: household.owner.loginIdentifier,
          ...contactOf(household.owner.loginIdentifier),
          transferContent: transferContentOf(household.id),
          snapshot,
        };
      }),
    );
    return { items, page, limit, total };
  }

  async getHousehold(householdId: string) {
    const household = await this.prisma.household.findUnique({
      where: { id: householdId },
      select: {
        id: true,
        displayName: true,
        owner: { select: { loginIdentifier: true } },
      },
    });
    if (!household) {
      throw notFound('HOUSEHOLD_NOT_FOUND', 'Không tìm thấy hộ.');
    }
    const [snapshot, history, pending, plans] = await Promise.all([
      this.quota.snapshot(householdId),
      this.prisma.subscription.findMany({
        where: { householdId },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.subscription.findFirst({
        where: { householdId, status: 'PENDING' },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.plan.findMany({
        where: { status: 'ACTIVE', code: { not: 'FREE' } },
        orderBy: { monthlyPriceVnd: 'asc' },
      }),
    ]);
    const planPreviews = await Promise.all(
      plans.map(async (plan) => ({
        plan: {
          id: plan.id,
          code: plan.code,
          name: plan.name,
          monthlyPriceVnd: plan.monthlyPriceVnd,
          questionLimit: plan.questionLimit,
          scanLimit: plan.scanLimit,
        },
        preview: await this.subscriptions.startPreview(householdId, plan, {
          snapshot,
        }),
      })),
    );
    return {
      household: {
        id: household.id,
        displayName: household.displayName,
        loginIdentifier: household.owner.loginIdentifier,
        ...contactOf(household.owner.loginIdentifier),
        transferContent: transferContentOf(household.id),
      },
      snapshot,
      pending: pending
        ? {
            id: pending.id,
            planId: pending.planId,
            planName: pending.plan.name,
            months: pending.months,
            priceVnd: pending.priceVnd,
            createdAt: pending.createdAt.toISOString(),
          }
        : null,
      subscriptions: history.map((sub) => ({
        id: sub.id,
        planId: sub.planId,
        planName: sub.plan.name,
        planCode: sub.plan.code,
        months: sub.months,
        carriedMonths: sub.carriedMonths,
        priceVnd: sub.priceVnd,
        amountVnd: sub.amountVnd,
        status: sub.status,
        startsOn: sub.startsOn ? utcDateToDateString(sub.startsOn) : null,
        expiresOn: sub.expiresOn ? utcDateToDateString(sub.expiresOn) : null,
        note: sub.note,
        decidedAt: sub.decidedAt?.toISOString() ?? null,
        cancelNote: sub.cancelNote,
        canceledAt: sub.canceledAt?.toISOString() ?? null,
        createdAt: sub.createdAt.toISOString(),
      })),
      plans: planPreviews,
    };
  }

  private async attentionSubscriptions(
    today: string,
    planId: string | undefined,
    householdIds: string[] | undefined,
  ): Promise<AdminSubscriptionItem[]> {
    const fromDate = addDaysToDateString(today, -ATTENTION_WINDOW_DAYS);
    const toDate = addDaysToDateString(today, ATTENTION_WINDOW_DAYS);
    const rows = await this.prisma.subscription.findMany({
      where: {
        status: 'ACTIVE',
        expiresOn: { gte: dateStringToUtcDate(fromDate) },
        ...(householdIds ? { householdId: { in: householdIds } } : {}),
      },
      include: {
        plan: true,
        household: {
          select: {
            id: true,
            displayName: true,
            owner: { select: { loginIdentifier: true } },
          },
        },
      },
    });
    const latestByHousehold = new Map<string, SubscriptionRecord>();
    for (const row of rows) {
      const record = this.toRecord(row);
      const previous = latestByHousehold.get(record.householdId);
      const recordExpires = record.expiresOn
        ? utcDateToDateString(record.expiresOn)
        : '';
      const previousExpires = previous?.expiresOn
        ? utcDateToDateString(previous.expiresOn)
        : '';
      const recordStarts = record.startsOn ? record.startsOn.getTime() : 0;
      const previousStarts = previous?.startsOn
        ? previous.startsOn.getTime()
        : 0;
      if (
        !previous ||
        recordExpires > previousExpires ||
        (recordExpires === previousExpires && recordStarts > previousStarts)
      ) {
        latestByHousehold.set(record.householdId, record);
      }
    }
    const selected = [...latestByHousehold.values()].filter((sub) => {
      if (!sub.expiresOn) return false;
      const expiresOn = utcDateToDateString(sub.expiresOn);
      if (expiresOn < fromDate || expiresOn > toDate) return false;
      return !planId || sub.planId === planId;
    });
    selected.sort((a, b) => {
      const left = a.expiresOn ? utcDateToDateString(a.expiresOn) : '';
      const right = b.expiresOn ? utcDateToDateString(b.expiresOn) : '';
      return left.localeCompare(right);
    });
    return selected.map((sub) => subscriptionItemOf(sub));
  }

  private async findHouseholdIds(search: string): Promise<string[]> {
    const trimmed = search.trim();
    if (!trimmed) return [];
    const codeRows = /^NOMO[0-9A-F]{8}$/i.test(trimmed)
      ? await this.prisma.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "Household"
          WHERE UPPER('NOMO' || RIGHT(REPLACE("id"::text, '-', ''), 8)) = ${trimmed.toUpperCase()}
        `
      : [];
    const rows = await this.prisma.household.findMany({
      where: {
        OR: [
          { displayName: { contains: trimmed, mode: 'insensitive' } },
          {
            owner: {
              loginIdentifier: { contains: trimmed, mode: 'insensitive' },
            },
          },
          ...(codeRows.length > 0
            ? [{ id: { in: codeRows.map((row) => row.id) } }]
            : []),
        ],
      },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  private async lastApprovedByHousehold(
    householdIds: string[],
  ): Promise<Map<string, { decidedAt: string; amountVnd: number | null }>> {
    if (householdIds.length === 0) return new Map();
    const rows = await this.prisma.subscription.findMany({
      where: {
        householdId: { in: householdIds },
        status: { in: ['ACTIVE', 'CANCELED'] },
        decidedAt: { not: null },
      },
      select: {
        householdId: true,
        decidedAt: true,
        amountVnd: true,
      },
      orderBy: { decidedAt: 'desc' },
    });
    const result = new Map<
      string,
      { decidedAt: string; amountVnd: number | null }
    >();
    for (const row of rows) {
      if (result.has(row.householdId) || !row.decidedAt) continue;
      result.set(row.householdId, {
        decidedAt: row.decidedAt.toISOString(),
        amountVnd: row.amountVnd,
      });
    }
    return result;
  }

  private toRecord(
    row: Subscription & {
      plan: Plan;
      household: {
        id: string;
        displayName: string;
        owner: { loginIdentifier: string };
      };
    },
  ): SubscriptionRecord {
    return {
      ...row,
      household: {
        id: row.household.id,
        displayName: row.household.displayName,
        loginIdentifier: row.household.owner.loginIdentifier,
        ...contactOf(row.household.owner.loginIdentifier),
      },
    };
  }
}
