import type {
  EventType,
  OutputType,
  Prisma,
  SafetyCheck,
  SafetyWindow,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { assertEventAllowed } from '../../farm-records/domain/farm-records.js';
import {
  type PreparedApplication,
  SafetyDecisionService,
} from '../../safety-decision/application/safety-decision.service.js';
import { REASON } from '../../safety-decision/domain/safety-policy.js';
import { isUniqueViolation } from './drafting/capture-support.js';

const CARE_TASK_APPLICATION_EVENTS: Record<string, EventType> = {
  fertilize: 'FERTILIZING',
  fertilizing: 'FERTILIZING',
  spray: 'PESTICIDE_APPLICATION',
  pesticide_application: 'PESTICIDE_APPLICATION',
  vaccination: 'VACCINATION',
  vaccine: 'VACCINATION',
  medicine: 'PESTICIDE_APPLICATION',
};

export async function recordCareTaskApplication(
  services: {
    prisma: PrismaService;
    outbox: OutboxService;
    carePlanning: CarePlanningService;
    safety: SafetyDecisionService;
  },
  actor: { householdId: string; accountId: string },
  taskId: string,
  input: {
    productKey: string;
    productVersion?: number;
    appliedAt: string;
    quantity?: string;
    outputType?: OutputType;
    actionType?: string;
    idempotencyKey?: string;
    note?: string;
  },
) {
  const productKey = input.productKey.trim();
  if (!productKey) {
    throw badRequest(
      'PRODUCT_REQUIRED',
      'Cần sản phẩm đã được duyệt trong danh mục.',
    );
  }
  const appliedAtInput = input.appliedAt.trim();
  if (!appliedAtInput) {
    throw badRequest('APPLIED_AT_REQUIRED', 'Cần thời điểm sử dụng.');
  }
  const resolved = await services.carePlanning.resolveTaskForApplication(
    actor.householdId,
    taskId,
    input.idempotencyKey,
  );
  if (resolved.replayed) {
    const event = resolved.event;
    return {
      task: {
        id: resolved.task.id,
        status: resolved.task.status,
        completedEventId: resolved.task.completedEventId,
        completedAt: resolved.task.completedAt?.toISOString() ?? null,
        version: resolved.task.version,
      },
      event: event
        ? {
            id: event.id,
            eventType: event.eventType,
            occurredAt: event.occurredAt.toISOString(),
            unitId: event.unitId,
            siteId: event.siteId,
          }
        : null,
      checkId: null,
      windowId: null,
      replayed: true,
    };
  }
  const eventType =
    CARE_TASK_APPLICATION_EVENTS[resolved.task.taskType.trim().toLowerCase()];
  if (!eventType) {
    throw badRequest(
      'CARE_TASK_APPLICATION_UNSUPPORTED',
      'Loại việc chăm sóc này không hỗ trợ ghi nhận bón/phun/tiêm.',
      { taskType: resolved.task.taskType },
    );
  }
  const actionType = input.actionType?.trim().toUpperCase() || eventType;
  const prepared = await services.safety.evaluateForCapture(actor.householdId, {
    unitId: resolved.unit.id,
    siteId: resolved.unit.siteId,
    productKey,
    ...(input.productVersion !== undefined
      ? { productVersion: input.productVersion }
      : {}),
    ...(input.quantity?.trim() ? { quantity: input.quantity.trim() } : {}),
    ...(input.outputType ? { outputType: input.outputType } : {}),
    appliedAt: appliedAtInput,
    actionType,
  });
  const blockingReasons: string[] = [
    REASON.PRODUCT_REQUIRED,
    REASON.PRODUCT_NOT_FOUND,
    REASON.PRODUCT_NOT_APPROVED,
    REASON.APPLIED_AT_REQUIRED,
    REASON.OUTPUT_TYPE_REQUIRED,
    REASON.TARGET_USE_MISSING,
    REASON.WITHHOLD_DAYS_MISSING,
  ];
  if (
    prepared.decision.verdict === 'C' ||
    prepared.decision.reasonCodes.some((code) => blockingReasons.includes(code))
  ) {
    const rejected = await services.safety.recordRejectedCheck(actor, {
      unitId: resolved.unit.id,
      siteId: resolved.unit.siteId,
      actionType,
      prepared,
    });
    if (prepared.decision.verdict === 'C') {
      throw unprocessable(
        'SAFETY_CONTRAINDICATED',
        'Sản phẩm bị chống chỉ định cho đối tượng/sản phẩm thu hoạch này; không ghi nhận bón/phun.',
        {
          checkId: rejected.id,
          verdict: rejected.verdict,
          reasonCodes: rejected.reasonCodes,
        },
      );
    }
    throw badRequest(
      'SAFETY_DATA_REQUIRED',
      'Thiếu dữ liệu an toàn bắt buộc hoặc sản phẩm chưa được duyệt; chưa ghi nhận bón/phun.',
      {
        checkId: rejected.id,
        verdict: rejected.verdict,
        reasonCodes: rejected.reasonCodes,
      },
    );
  }
  const appliedAt = prepared.decision.appliedAt ?? new Date(appliedAtInput);
  const timePrecision = prepared.decision.timePrecision ?? 'DAY';
  const eventId = uuidv7();
  const now = new Date();
  const productVersion =
    prepared.decision.productVersion ?? input.productVersion ?? null;
  const eventPayload = {
    intent: 'record_input_application',
    productKey: prepared.decision.productKey ?? productKey,
    productVersion,
    productText: prepared.product?.name ?? productKey,
    outputType: prepared.decision.outputType ?? input.outputType ?? null,
    appliedAt: appliedAt.toISOString(),
    timePrecision,
    quantity: input.quantity?.trim() || null,
    careTaskId: resolved.task.id,
    taskId: resolved.task.id,
    note: input.note?.trim() || `Hoàn thành việc: ${resolved.task.title}`,
  };
  assertEventAllowed(eventType, eventPayload);
  try {
    const { check, window } = await services.prisma.$transaction(async (tx) => {
      const event = await tx.eventLog.create({
        data: {
          id: eventId,
          householdId: actor.householdId,
          unitId: resolved.unit.id,
          siteId: resolved.unit.siteId,
          eventType,
          occurredAt: appliedAt,
          timePrecision,
          source: 'MANUAL',
          payload: eventPayload as Prisma.InputJsonValue,
          createdBy: actor.accountId,
        },
      });
      const safetyCheck = await services.safety.recordApplicationCheck(
        tx,
        actor.accountId,
        {
          householdId: actor.householdId,
          unitId: resolved.unit.id,
          siteId: resolved.unit.siteId,
          checkType: 'PRE_ACTION',
          actionType,
          sourceEventId: event.id,
          prepared,
        },
      );
      const safetyWindow = await services.safety.openWindowForApplication(tx, {
        householdId: actor.householdId,
        unitId: resolved.unit.id,
        sourceEventId: event.id,
        prepared,
      });
      await services.carePlanning.completeTaskFromApplication(tx, {
        householdId: actor.householdId,
        actorId: actor.accountId,
        taskId: resolved.task.id,
        eventId: event.id,
        idempotencyKey: input.idempotencyKey,
        completedAt: now,
      });
      await emitApplicationSafetyOutbox(services.outbox, tx, {
        householdId: actor.householdId,
        eventId: event.id,
        unitId: resolved.unit.id,
        siteId: resolved.unit.siteId,
        check: safetyCheck,
        window: safetyWindow,
        prepared,
      });
      return { check: safetyCheck, window: safetyWindow };
    });
    return {
      task: {
        id: resolved.task.id,
        status: 'DONE',
        completedEventId: eventId,
        completedAt: now.toISOString(),
        version: resolved.task.version + 1,
      },
      event: {
        id: eventId,
        eventType,
        occurredAt: appliedAt.toISOString(),
        unitId: resolved.unit.id,
        siteId: resolved.unit.siteId,
      },
      checkId: check.id,
      windowId: window?.id ?? null,
      replayed: false,
    };
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'Idempotency key đã được dùng cho việc khác.',
      );
    }
    throw error;
  }
}

async function emitApplicationSafetyOutbox(
  outbox: OutboxService,
  tx: Prisma.TransactionClient,
  input: {
    householdId: string;
    eventId: string;
    unitId: string;
    siteId: string | null;
    check: SafetyCheck;
    window: SafetyWindow | null;
    prepared: PreparedApplication;
  },
): Promise<void> {
  const decision = input.prepared.decision;
  await outbox.add(tx, {
    type: 'safety.application.recorded',
    aggregateId: input.eventId,
    householdId: input.householdId,
    payload: {
      eventId: input.eventId,
      checkId: input.check.id,
      unitId: input.unitId,
      siteId: input.siteId,
      outputType: decision.outputType ?? null,
      productKey: decision.productKey ?? null,
      productVersion: decision.productVersion ?? null,
      appliedAt: decision.appliedAt ? decision.appliedAt.toISOString() : null,
      withholdDays: decision.withholdDays ?? null,
      verdict: input.check.verdict,
      reasonCodes: input.check.reasonCodes,
    },
  });
  if (input.window) {
    await outbox.add(tx, {
      type: 'safety.window.opened',
      aggregateId: input.window.id,
      householdId: input.householdId,
      payload: {
        windowId: input.window.id,
        sourceEventId: input.eventId,
        eventId: input.eventId,
        unitId: input.unitId,
        outputType: input.window.outputType,
        productKey: input.window.productKey,
        productVersion: input.window.productVersion,
        withholdDays: input.window.withholdDays,
        appliedAt: input.window.appliedAt.toISOString(),
        safeFrom: input.window.safeFrom.toISOString(),
        policyVersion: input.window.policyVersion,
      },
    });
  }
}
