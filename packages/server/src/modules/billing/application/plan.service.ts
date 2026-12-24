import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Plan, type PlanStatus, Prisma } from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import {
  dateStringToUtcDate,
  toVietnamDateString,
} from '../../../shared/time/vietnam-time.js';

const PLAN_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,29}$/;
const PLAN_STATUSES: PlanStatus[] = ['DRAFT', 'ACTIVE', 'RETIRED'];

export interface CreatePlanInput {
  code: string;
  name: string;
  description?: string | null;
  monthlyPriceVnd: number;
  questionLimit?: number | null;
  scanLimit?: number | null;
  status: PlanStatus;
}

export interface UpdatePlanInput {
  name?: string;
  description?: string | null;
  monthlyPriceVnd?: number;
  questionLimit?: number | null;
  scanLimit?: number | null;
  status?: PlanStatus;
}

export interface PlanWithHouseholdCount extends Plan {
  householdCount: number;
}

function normalizeName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 80) {
    throw badRequest(
      'INVALID_PLAN_NAME',
      'Tên gói không được rỗng và tối đa 80 ký tự.',
    );
  }
  return name;
}

function normalizePrice(value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw badRequest(
      'INVALID_PLAN_PRICE',
      'Giá gói phải là số nguyên không âm.',
    );
  }
  return value;
}

function normalizeLimit(
  value: number | null | undefined,
  field: string,
): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 0) {
    throw badRequest(
      'INVALID_PLAN_LIMIT',
      `${field} phải là số nguyên không âm hoặc rỗng.`,
    );
  }
  return value;
}

function normalizeDescription(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function normalizeStatus(value: PlanStatus): PlanStatus {
  if (!PLAN_STATUSES.includes(value)) {
    throw badRequest('INVALID_PLAN_STATUS', 'Trạng thái gói không hợp lệ.');
  }
  return value;
}

@Injectable()
export class PlanService {
  private readonly logger = new Logger(PlanService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async listWithHouseholdCounts(): Promise<PlanWithHouseholdCount[]> {
    const today = dateStringToUtcDate(toVietnamDateString(this.clock.now()));
    const [plans, activeSubs, totalHouseholds] = await Promise.all([
      this.prisma.plan.findMany({ orderBy: { monthlyPriceVnd: 'asc' } }),
      this.prisma.subscription.findMany({
        where: {
          status: 'ACTIVE',
          startsOn: { lte: today },
          expiresOn: { gte: today },
          household: { status: 'ACTIVE' },
        },
        select: { planId: true, householdId: true },
        distinct: ['planId', 'householdId'],
      }),
      this.prisma.household.count({ where: { status: 'ACTIVE' } }),
    ]);
    const counts = new Map<string, number>();
    const paidHouseholds = new Set<string>();
    for (const sub of activeSubs) {
      counts.set(sub.planId, (counts.get(sub.planId) ?? 0) + 1);
      paidHouseholds.add(sub.householdId);
    }
    return plans.map((plan) => ({
      ...plan,
      householdCount:
        plan.code === 'FREE'
          ? Math.max(0, totalHouseholds - paidHouseholds.size)
          : (counts.get(plan.id) ?? 0),
    }));
  }

  async create(adminId: string, input: CreatePlanInput): Promise<Plan> {
    const code = input.code.trim().toUpperCase();
    if (!PLAN_CODE_PATTERN.test(code)) {
      throw badRequest(
        'INVALID_PLAN_CODE',
        'Mã gói gồm 2–30 ký tự chữ in hoa, số hoặc dấu gạch.',
      );
    }
    const name = normalizeName(input.name);
    const monthlyPriceVnd = normalizePrice(input.monthlyPriceVnd);
    const questionLimit = normalizeLimit(input.questionLimit, 'questionLimit');
    const scanLimit = normalizeLimit(input.scanLimit, 'scanLimit');
    const status = normalizeStatus(input.status);
    try {
      const plan = await this.prisma.plan.create({
        data: {
          code,
          name,
          description: normalizeDescription(input.description),
          monthlyPriceVnd,
          questionLimit,
          scanLimit,
          status,
        },
      });
      this.logger.log(
        JSON.stringify({
          event: 'plan.created',
          adminId,
          planId: plan.id,
          code: plan.code,
        }),
      );
      return plan;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw conflict('PLAN_CODE_TAKEN', 'Mã gói đã tồn tại.');
      }
      throw error;
    }
  }

  async update(
    adminId: string,
    planId: string,
    input: UpdatePlanInput,
  ): Promise<Plan> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.plan.findUnique({ where: { id: planId } });
      if (!current) {
        throw notFound('PLAN_NOT_FOUND', 'Không tìm thấy gói.');
      }
      const next = {
        name:
          input.name !== undefined ? normalizeName(input.name) : current.name,
        description:
          input.description !== undefined
            ? normalizeDescription(input.description)
            : current.description,
        monthlyPriceVnd:
          input.monthlyPriceVnd !== undefined
            ? normalizePrice(input.monthlyPriceVnd)
            : current.monthlyPriceVnd,
        questionLimit:
          input.questionLimit !== undefined
            ? normalizeLimit(input.questionLimit, 'questionLimit')
            : current.questionLimit,
        scanLimit:
          input.scanLimit !== undefined
            ? normalizeLimit(input.scanLimit, 'scanLimit')
            : current.scanLimit,
        status:
          input.status !== undefined
            ? normalizeStatus(input.status)
            : current.status,
      };
      if (
        current.code === 'FREE' &&
        (next.monthlyPriceVnd !== 0 || next.status !== 'ACTIVE')
      ) {
        throw conflict(
          'FREE_PLAN_LOCKED',
          'Không thể đổi giá hoặc trạng thái của gói miễn phí.',
        );
      }
      const updated = await tx.plan.update({
        where: { id: planId },
        data: next,
      });
      const before = {
        name: current.name,
        description: current.description,
        monthlyPriceVnd: current.monthlyPriceVnd,
        questionLimit: current.questionLimit,
        scanLimit: current.scanLimit,
        status: current.status,
      };
      const after = {
        name: updated.name,
        description: updated.description,
        monthlyPriceVnd: updated.monthlyPriceVnd,
        questionLimit: updated.questionLimit,
        scanLimit: updated.scanLimit,
        status: updated.status,
      };
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        this.logger.log(
          JSON.stringify({
            event: 'plan.updated',
            adminId,
            planId: updated.id,
            code: updated.code,
            before,
            after,
          }),
        );
      }
      return updated;
    });
  }
}
