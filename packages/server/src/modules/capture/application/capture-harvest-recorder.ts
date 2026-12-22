import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { closeCarePlan } from '../../care-planning/application/close-care-plan.js';
import {
  type HarvestDetails,
  harvestSafetyOf,
  normalizeHarvest,
} from '../../farm-records/domain/harvest.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import {
  inferOutputTypeFromDomain,
  isUniqueViolation,
} from './drafting/capture-support.js';

export interface HarvestServices {
  prisma: PrismaService;
  outbox: OutboxService;
  safety: SafetyDecisionService;
  carePlanning: CarePlanningService;
}

interface Actor {
  householdId: string;
  accountId: string;
}

/**
 * Ticks the scheduled work a journal entry finished. Work that was closed or
 * moved to another plan meanwhile is skipped: the entry itself is still true.
 */
export async function completeLinkedTasks(
  tx: Prisma.TransactionClient,
  carePlanning: CarePlanningService,
  actor: Actor,
  input: { unitId: string; eventId: string; taskIds: string[] },
): Promise<string[]> {
  if (input.taskIds.length === 0) return [];
  const open = await tx.careTask.findMany({
    where: {
      id: { in: input.taskIds },
      unitId: input.unitId,
      status: { in: ['PENDING', 'OVERDUE'] },
      plan: { householdId: actor.householdId, status: 'ACTIVE' },
    },
    select: { id: true },
  });
  for (const task of open) {
    await carePlanning.completeTaskFromApplication(tx, {
      householdId: actor.householdId,
      actorId: actor.accountId,
      taskId: task.id,
      eventId: input.eventId,
    });
  }
  return open.map((task) => task.id);
}

/**
 * Everything a saved harvest entry leads to: the safety state at picking time,
 * the finished task and, when the crop is over, the end of its plan. Produce
 * already picked is never refused; it is marked so nobody takes it for safe.
 */
export async function settleHarvest(
  tx: Prisma.TransactionClient,
  services: Pick<HarvestServices, 'outbox' | 'safety' | 'carePlanning'>,
  actor: Actor,
  input: {
    eventId: string;
    unitId: string;
    siteId: string;
    harvestedAt: Date;
    dayOnly: boolean;
    details: HarvestDetails;
    taskIds: string[];
  },
) {
  const { details } = input;
  const { check, safeFrom } = await services.safety.recordHarvestCheck(
    tx,
    actor,
    {
      unitId: input.unitId,
      siteId: input.siteId,
      sourceEventId: input.eventId,
      harvestedAt: input.harvestedAt,
      dayOnly: input.dayOnly,
      ...(details.outputType ? { outputType: details.outputType } : {}),
    },
  );
  const safety = {
    status: harvestSafetyOf(check),
    safeFrom: safeFrom ? safeFrom.toISOString() : null,
    checkId: check.id,
    reasonCodes: check.reasonCodes,
  };
  const event = await tx.eventLog.findUniqueOrThrow({
    where: { id: input.eventId },
    select: { payload: true },
  });
  await tx.eventLog.update({
    where: { id: input.eventId },
    data: {
      payload: { ...(event.payload as Prisma.JsonObject), safety },
    },
  });
  const completedTaskIds = await completeLinkedTasks(
    tx,
    services.carePlanning,
    actor,
    input,
  );
  if (details.finished) {
    await tx.productionUnit.update({
      where: { id: input.unitId },
      data: { status: 'HARVESTED' },
    });
    await closeCarePlan(tx, input.unitId);
  }
  await services.outbox.add(tx, {
    type: 'farm.harvest.recorded',
    aggregateId: input.eventId,
    householdId: actor.householdId,
    payload: {
      eventId: input.eventId,
      unitId: input.unitId,
      quantity: details.quantity,
      quantityUnit: details.quantityUnit,
      quality: details.quality,
      safetyStatus: safety.status,
      checkId: check.id,
      completedTaskIds,
      finished: details.finished,
    },
  });
  return { safety, completedTaskIds };
}

/** The form on the farm page; the same record as a spoken harvest. */
export async function recordHarvest(
  services: HarvestServices,
  actor: Actor,
  input: {
    id: string;
    unitId: string;
    harvestedAt: string;
    note?: string;
  } & Record<string, unknown>,
) {
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(input.harvestedAt);
  const harvestedAt = new Date(
    dayOnly ? `${input.harvestedAt}T00:00:00+07:00` : input.harvestedAt,
  );
  if (
    Number.isNaN(harvestedAt.getTime()) ||
    harvestedAt.getTime() > Date.now() + 5 * 60_000
  ) {
    throw badRequest(
      'INVALID_HARVEST_DATE',
      'Ngày thu hoạch không hợp lệ hoặc chưa tới.',
    );
  }
  const unit = await services.prisma.productionUnit.findFirst({
    where: {
      id: input.unitId,
      site: { farm: { householdId: actor.householdId } },
    },
  });
  if (!unit) {
    throw notFound(
      'PRODUCTION_UNIT_NOT_FOUND',
      'Không tìm thấy đơn vị sản xuất thuộc hộ.',
    );
  }
  const details = normalizeHarvest({
    ...input,
    outputType: input.outputType ?? inferOutputTypeFromDomain(unit.domain),
  });
  const task = (
    await services.carePlanning.listOpenTasks(actor.householdId)
  ).find((item) => item.unitId === unit.id && item.taskType === 'harvest');
  const note = input.note?.trim();
  try {
    return await services.prisma.$transaction(async (tx) => {
      await tx.eventLog.create({
        data: {
          id: input.id,
          householdId: actor.householdId,
          unitId: unit.id,
          siteId: unit.siteId,
          eventType: 'HARVEST',
          occurredAt: harvestedAt,
          timePrecision: dayOnly ? 'DAY' : 'EXACT',
          source: 'MANUAL',
          payload: {
            ...details,
            ...(note ? { note } : {}),
          } as unknown as Prisma.InputJsonValue,
          createdBy: actor.accountId,
        },
      });
      const settled = await settleHarvest(tx, services, actor, {
        eventId: input.id,
        unitId: unit.id,
        siteId: unit.siteId,
        harvestedAt,
        dayOnly,
        details,
        taskIds: task ? [task.id] : [],
      });
      return { eventId: input.id, ...settled, replayed: false };
    });
  } catch (error) {
    // Sent twice (double tap, lost reply): the first one already counts.
    if (!isUniqueViolation(error)) throw error;
    const saved = await services.prisma.eventLog.findFirst({
      where: {
        id: input.id,
        householdId: actor.householdId,
        unitId: unit.id,
        eventType: 'HARVEST',
      },
    });
    if (!saved) {
      throw conflict('IDEMPOTENCY_KEY_REUSED', 'Mã lượt ghi đã được dùng.');
    }
    const payload = saved.payload as Prisma.JsonObject;
    return {
      eventId: saved.id,
      safety: payload.safety ?? null,
      completedTaskIds: [],
      replayed: true,
    };
  }
}
