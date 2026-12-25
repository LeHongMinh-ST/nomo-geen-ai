import type { OutputType, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  DomainError,
  notFound,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import { HOUSEHOLD_PROFILE_FIELDS } from '../../../shared/household/household-profile.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { normalizeHouseholdProfilePatch } from '../../access-household/domain/household.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { isPreActionCareTaskType } from '../../care-planning/domain/care-planning.js';
import { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import type {
  BundleDraft,
  CreatedRef,
} from '../../farm-records/domain/farm-records.contract.js';
import { normalizeHarvest } from '../../farm-records/domain/harvest.js';
import { ReferenceCatalogService } from '../../knowledge/application/reference-catalog.service.js';
import type { PreparedApplication } from '../../safety-decision/application/safety-decision.service.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import { REASON } from '../../safety-decision/domain/safety-policy.js';
import type { CaptureRepository } from '../domain/capture.repository.js';
import { validateCaptureDrafts } from '../domain/capture-flow.js';
import { isNamedFertilizer } from '../domain/fertilizer.js';
import {
  type ExistingHouseholdProfile,
  sameHouseholdValue,
} from '../domain/household-planner.js';
import { asIds } from './capture-care-task-link.js';
import {
  completeLinkedTasks,
  settleHarvest,
} from './capture-harvest-recorder.js';
import {
  presentCaptureCommit,
  presentCaptureSession,
} from './capture-presenters.js';
import {
  harvestEventBody,
  isHarvestDraft,
} from './drafting/capture-harvest-draft.js';
import {
  asRecord,
  describeDrafts,
  draftsToInputs,
  isUniqueViolation,
} from './drafting/capture-support.js';

export interface CaptureConfirmDeps {
  repo: CaptureRepository;
  prisma: PrismaService;
  outbox: OutboxService;
  households: HouseholdService;
  catalog: ReferenceCatalogService;
  safety: SafetyDecisionService;
  records: FarmRecordsService;
  carePlanning: CarePlanningService;
}

async function requireCaptureSession(
  repo: CaptureRepository,
  actor: { householdId: string },
  sessionId: string,
) {
  const session = await repo.findSessionById(sessionId);
  if (!session || session.householdId !== actor.householdId) {
    throw notFound(
      'CAPTURE_SESSION_NOT_FOUND',
      'Không tìm thấy phiên nhập liệu.',
    );
  }
  return session;
}

export async function captureDraftVersionConflict(
  repo: CaptureRepository,
  sessionId: string,
) {
  const latestSession = await repo.findSessionById(sessionId);
  if (!latestSession) {
    return conflict(
      'DRAFT_VERSION_CONFLICT',
      'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
    );
  }
  const [turns, drafts] = await Promise.all([
    repo.listTurns(sessionId),
    repo.listDrafts(sessionId),
  ]);
  return conflict(
    'DRAFT_VERSION_CONFLICT',
    'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
    {
      currentDraftVersion: latestSession.draftVersion,
      latestSession: presentCaptureSession(latestSession, turns, drafts),
    },
  );
}

export async function confirmCapture(
  deps: CaptureConfirmDeps,
  actor: { householdId: string; accountId: string },
  sessionId: string,
  input: { draftVersion: number; idempotencyKey: string },
) {
  const {
    repo,
    prisma,
    outbox,
    households,
    catalog,
    safety,
    records,
    carePlanning,
  } = deps;
  const existing = await repo.findCommitByKey(input.idempotencyKey);
  if (existing) {
    if (existing.householdId !== actor.householdId) {
      throw notFound(
        'CAPTURE_SESSION_NOT_FOUND',
        'Không tìm thấy phiên nhập liệu.',
      );
    }
    if (existing.sessionId !== sessionId) {
      throw conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'Idempotency key đã được dùng cho phiên khác.',
      );
    }
    return presentCaptureCommit(existing);
  }

  const session = await requireCaptureSession(repo, actor, sessionId);
  if (session.expiresAt < new Date()) {
    await repo.updateSession(sessionId, {
      state: 'DISCARDED',
      discardReason: 'EXPIRED',
    });
    throw conflict('SESSION_EXPIRED', 'Phiên nhập liệu đã hết hạn.');
  }
  if (session.state !== 'CONFIRMING') {
    throw conflict(
      'INVALID_CAPTURE_STATE',
      'Chỉ có thể lưu khi phiên đang chờ xác nhận.',
      { state: session.state },
    );
  }
  if (session.draftVersion !== input.draftVersion) {
    throw await captureDraftVersionConflict(repo, sessionId);
  }
  const dbDrafts = await repo.listDrafts(sessionId);
  const drafts = draftsToInputs(dbDrafts);
  const { household } = await households.getHousehold(actor.householdId);
  const existingHousehold: ExistingHouseholdProfile = {
    displayName: household.displayName,
    provinceCode: household.provinceCode,
    communeCode: household.communeCode,
    goals: household.goals ?? [],
    sensitiveGroups: household.sensitiveGroups ?? [],
  };
  await validateCaptureDrafts(drafts, {
    draftValidation: { existingHousehold },
    locationPairExists: (provinceCode, communeCode) =>
      catalog.isLocationPairValid(provinceCode, communeCode),
  });

  const applicationDrafts = drafts.filter(
    (draft) => draft.payload.intent === 'record_input_application',
  );
  const preparedByDraftId = new Map<string, PreparedApplication>();
  const careTaskIdByDraftId = new Map<
    string,
    { id: string; taskType: string }
  >();
  for (const draft of applicationDrafts) {
    const payload = draft.payload;
    const actionType = String(payload.eventType ?? '').toUpperCase();
    const prepared = await safety.evaluateForCapture(actor.householdId, {
      unitId: typeof payload.unitId === 'string' ? payload.unitId : undefined,
      siteId: typeof payload.siteId === 'string' ? payload.siteId : undefined,
      productKey:
        typeof payload.productKey === 'string' ? payload.productKey : undefined,
      productVersion:
        typeof payload.productVersion === 'number'
          ? payload.productVersion
          : undefined,
      outputType:
        typeof payload.outputType === 'string'
          ? (payload.outputType.toUpperCase() as OutputType)
          : undefined,
      appliedAt:
        typeof payload.appliedAt === 'string' ? payload.appliedAt : undefined,
      quantity:
        typeof payload.quantity === 'string' ? payload.quantity : undefined,
      actionType,
    });
    // A fertilizer known by name only is recorded as such: the check stays
    // unverified and opens no waiting time, so nothing is called safe later.
    const blockingReasons: string[] = [
      ...(isNamedFertilizer(payload) ? [] : [REASON.PRODUCT_REQUIRED]),
      REASON.PRODUCT_NOT_FOUND,
      REASON.PRODUCT_NOT_APPROVED,
      REASON.APPLIED_AT_REQUIRED,
      REASON.OUTPUT_TYPE_REQUIRED,
    ];
    const hasBlockingReason = prepared.decision.reasonCodes.some((code) =>
      blockingReasons.includes(code),
    );
    if (prepared.decision.verdict === 'C' || hasBlockingReason) {
      const rejectedCheck = await safety.recordRejectedCheck(actor, {
        unitId: prepared.unitId,
        siteId: prepared.siteId,
        actionType,
        prepared,
      });
      if (prepared.decision.verdict === 'C') {
        throw unprocessable(
          'SAFETY_CONTRAINDICATED',
          'Sản phẩm bị chống chỉ định cho đối tượng/sản phẩm thu hoạch này; không ghi nhận bón/phun.',
          {
            checkId: rejectedCheck.id,
            verdict: rejectedCheck.verdict,
            reasonCodes: rejectedCheck.reasonCodes,
          },
        );
      }
      throw badRequest(
        'SAFETY_DATA_REQUIRED',
        'Thiếu dữ liệu an toàn bắt buộc hoặc sản phẩm chưa được duyệt; chưa ghi nhận bón/phun.',
        {
          checkId: rejectedCheck.id,
          verdict: rejectedCheck.verdict,
          reasonCodes: rejectedCheck.reasonCodes,
        },
      );
    }
    if (prepared.decision.appliedAt) {
      draft.payload.occurredAt = prepared.decision.appliedAt.toISOString();
      draft.payload.timePrecision = prepared.decision.timePrecision ?? 'EXACT';
    }
    // Only the body reaches the diary; answers given later change the payload.
    const body = { ...asRecord(payload.body) };
    for (const field of [
      'productKey',
      'productVersion',
      'productText',
      'outputType',
      'appliedAt',
      'timePrecision',
      'quantity',
    ]) {
      if (payload[field] !== undefined) body[field] = payload[field];
    }
    payload.body = body;
    const careTaskId =
      typeof payload.careTaskId === 'string' && payload.careTaskId.trim()
        ? payload.careTaskId.trim()
        : undefined;
    if (careTaskId) {
      const careTask = await prisma.careTask.findFirst({
        where: { id: careTaskId, plan: { householdId: actor.householdId } },
      });
      if (!careTask) {
        throw notFound(
          'CARE_TASK_NOT_FOUND',
          'Không tìm thấy việc chăm sóc trong hộ.',
        );
      }
      if (!careTask.safetyRequired) {
        throw conflict(
          'CARE_TASK_NOT_SAFETY_REQUIRED',
          'Việc chăm sóc này không yêu cầu luồng an toàn.',
          { careTaskId },
        );
      }
      if (!isPreActionCareTaskType(careTask.taskType)) {
        throw conflict(
          'CARE_TASK_FLOW_MISMATCH',
          'Việc này cần hoàn thành qua kiểm tra an toàn trước thu hoạch.',
          {
            careTaskId: careTask.id,
            taskType: careTask.taskType,
            action: 'COMPLETE_SAFETY_TASK',
            deepLink: `/farm?taskId=${careTask.id}`,
          },
        );
      }
      if (careTask.status !== 'PENDING' && careTask.status !== 'OVERDUE') {
        throw conflict(
          'CARE_TASK_NOT_COMPLETABLE',
          'Việc chăm sóc đã thay đổi trạng thái. Vui lòng tải lại.',
          { careTaskId, status: careTask.status },
        );
      }
      const unitId =
        typeof payload.unitId === 'string' ? payload.unitId : prepared.unitId;
      if (unitId && careTask.unitId !== unitId) {
        throw badRequest(
          'CARE_TASK_UNIT_MISMATCH',
          'Việc chăm sóc không thuộc đơn vị sản xuất đã chọn.',
          { careTaskId, unitId, taskUnitId: careTask.unitId },
        );
      }
      careTaskIdByDraftId.set(draft.id ?? '', {
        id: careTask.id,
        taskType: careTask.taskType,
      });
    }
    preparedByDraftId.set(draft.id ?? '', prepared);
  }

  const householdDrafts = drafts.filter(
    (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
  );
  let householdPatch: Record<string, unknown> | null = null;
  if (householdDrafts.length > 0) {
    const rawPatch: Record<string, unknown> = {};
    for (const draft of householdDrafts) {
      for (const field of HOUSEHOLD_PROFILE_FIELDS) {
        if (draft.payload[field] !== undefined) {
          rawPatch[field] = draft.payload[field];
        }
      }
    }
    if (Object.keys(rawPatch).length > 0) {
      const normalized = normalizeHouseholdProfilePatch(rawPatch) as Record<
        string,
        unknown
      >;
      const changed: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(normalized)) {
        if (!sameHouseholdValue(key, value, existingHousehold)) {
          changed[key] = value;
        }
      }
      if (Object.keys(changed).length > 0) householdPatch = changed;
    } else if (
      !householdDrafts.some(
        (draft) => draft.payload.intent === 'onboarding_conversation',
      )
    ) {
      normalizeHouseholdProfilePatch(rawPatch);
    }
  }
  const effectiveLocation = {
    provinceCode:
      typeof householdPatch?.provinceCode === 'string'
        ? householdPatch.provinceCode
        : household.provinceCode,
    communeCode:
      typeof householdPatch?.communeCode === 'string'
        ? householdPatch.communeCode
        : household.communeCode,
  };
  const commitId = uuidv7();
  try {
    const commit = await prisma.$transaction(async (tx) => {
      const updated = await tx.captureSession.updateMany({
        where: {
          id: sessionId,
          state: 'CONFIRMING',
          draftVersion: input.draftVersion,
        },
        data: { state: 'COMMITTING', lastActivityAt: new Date() },
      });
      if (updated.count === 0) {
        throw conflict(
          'DRAFT_VERSION_CONFLICT',
          'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
        );
      }
      const createdRefs: unknown[] = [];
      let farmRefs: CreatedRef[] = [];
      const farmDrafts = drafts.filter(
        (draft) =>
          draft.entityType !== 'CARE_PLAN' &&
          draft.entityType !== 'HOUSEHOLD_PROFILE',
      );
      const careDrafts = drafts.filter(
        (draft) => draft.entityType === 'CARE_PLAN',
      );
      if (farmDrafts.length > 0) {
        for (const draft of farmDrafts.filter(isHarvestDraft)) {
          draft.payload.body = harvestEventBody(draft.payload);
        }
        const bundle: BundleDraft[] = farmDrafts.map((draft) => ({
          id: draft.id ?? '',
          entityType: draft.entityType as BundleDraft['entityType'],
          operation: draft.operation,
          ...(draft.targetId ? { targetId: draft.targetId } : {}),
          ...(typeof draft.baseVersion === 'number'
            ? { baseVersion: draft.baseVersion }
            : {}),
          payload: draft.payload,
          fieldProvenance: draft.fieldProvenance,
        }));
        farmRefs = await records.commitCaptureBundle(tx, {
          sessionId,
          householdId: actor.householdId,
          actorId: actor.accountId,
          source: 'VOICE_CAPTURE',
          location: effectiveLocation,
          drafts: bundle,
        });
        createdRefs.push(...farmRefs);
      }
      if (householdPatch) {
        await tx.household.update({
          where: { id: actor.householdId },
          data: householdPatch as Prisma.HouseholdUpdateInput,
        });
      }
      for (const draft of householdDrafts) {
        if (
          householdPatch ||
          draft.payload.intent === 'onboarding_conversation'
        ) {
          createdRefs.push({
            draftId: draft.id ?? '',
            entityType: 'HOUSEHOLD_PROFILE',
            id: actor.householdId,
          });
        }
      }
      for (const draft of applicationDrafts) {
        const prepared = preparedByDraftId.get(draft.id ?? '');
        const eventId = farmRefs.find(
          (ref) => ref.draftId === draft.id && ref.entityType === 'EVENT_LOG',
        )?.id;
        if (!prepared || !eventId) continue;
        const unitId =
          typeof draft.payload.unitId === 'string'
            ? draft.payload.unitId
            : prepared.unitId;
        if (!unitId) {
          throw badRequest(
            'APPLICATION_TARGET_REQUIRED',
            'Cần chọn đơn vị sản xuất để ghi nhận bón/phun.',
          );
        }
        const siteId =
          typeof draft.payload.siteId === 'string'
            ? draft.payload.siteId
            : prepared.siteId;
        const actionType = String(draft.payload.eventType ?? '').toUpperCase();
        const check = await safety.recordApplicationCheck(tx, actor.accountId, {
          householdId: actor.householdId,
          unitId,
          siteId,
          checkType: 'PRE_ACTION',
          actionType,
          sourceEventId: eventId,
          prepared,
        });
        const window = await safety.openWindowForApplication(tx, {
          householdId: actor.householdId,
          unitId,
          sourceEventId: eventId,
          prepared,
        });
        await outbox.add(tx, {
          type: 'safety.application.recorded',
          aggregateId: eventId,
          householdId: actor.householdId,
          payload: {
            eventId,
            checkId: check.id,
            unitId,
            siteId: siteId ?? null,
            outputType: prepared.decision.outputType ?? null,
            productKey: prepared.decision.productKey ?? null,
            productVersion: prepared.decision.productVersion ?? null,
            appliedAt: prepared.decision.appliedAt
              ? prepared.decision.appliedAt.toISOString()
              : null,
            withholdDays: prepared.decision.withholdDays ?? null,
            verdict: check.verdict,
            reasonCodes: check.reasonCodes,
          },
        });
        if (window) {
          await outbox.add(tx, {
            type: 'safety.window.opened',
            aggregateId: window.id,
            householdId: actor.householdId,
            payload: {
              windowId: window.id,
              sourceEventId: eventId,
              eventId,
              unitId,
              outputType: window.outputType,
              productKey: window.productKey,
              productVersion: window.productVersion,
              withholdDays: window.withholdDays,
              appliedAt: window.appliedAt.toISOString(),
              safeFrom: window.safeFrom.toISOString(),
              policyVersion: window.policyVersion,
            },
          });
        }
        const careTaskRef = careTaskIdByDraftId.get(draft.id ?? '');
        if (careTaskRef) {
          const completed = await tx.careTask.updateMany({
            where: {
              id: careTaskRef.id,
              taskType: careTaskRef.taskType,
              safetyRequired: true,
              status: { in: ['PENDING', 'OVERDUE'] },
              completedEventId: null,
            },
            data: {
              status: 'DONE',
              completedEventId: eventId,
              completedAt: new Date(),
              version: { increment: 1 },
            },
          });
          if (completed.count === 0) {
            throw conflict(
              'CARE_TASK_NOT_COMPLETABLE',
              'Việc chăm sóc đã thay đổi trạng thái. Vui lòng tải lại.',
              { careTaskId: careTaskRef.id },
            );
          }
        }
      }
      for (const draft of farmDrafts) {
        const eventId = farmRefs.find(
          (ref) => ref.draftId === draft.id && ref.entityType === 'EVENT_LOG',
        )?.id;
        const unitId = draft.payload.unitId;
        if (!eventId || typeof unitId !== 'string') continue;
        const taskIds = asIds(draft.payload.careTaskIds);
        if (isHarvestDraft(draft)) {
          await settleHarvest(tx, { outbox, safety, carePlanning }, actor, {
            eventId,
            unitId,
            siteId: String(draft.payload.siteId),
            harvestedAt: new Date(String(draft.payload.occurredAt)),
            dayOnly: draft.payload.timePrecision !== 'EXACT',
            details: normalizeHarvest(draft.payload),
            taskIds,
          });
        } else {
          await completeLinkedTasks(tx, carePlanning, actor, {
            unitId,
            eventId,
            taskIds,
          });
        }
      }
      for (const careDraft of careDrafts) {
        if (careDraft.payload.intent === 'reschedule_care_task') {
          createdRefs.push(
            await carePlanning.commitRescheduleDraft(tx, {
              householdId: actor.householdId,
              draft: careDraft,
            }),
          );
          continue;
        }
        createdRefs.push(
          await carePlanning.commitCaptureDraft(tx, {
            householdId: actor.householdId,
            actorId: actor.accountId,
            captureSessionId: sessionId,
            draft: careDraft,
          }),
        );
      }
      const sessionVersions = asRecord(session.providerVersions);
      const createdCommit = await tx.captureCommit.create({
        data: {
          id: commitId,
          sessionId,
          householdId: actor.householdId,
          accountId: actor.accountId,
          draftVersion: input.draftVersion,
          idempotencyKey: input.idempotencyKey,
          status: 'COMMITTED',
          createdRefs: createdRefs as Prisma.InputJsonValue,
          rulePackVersion: 'mvp1',
          validatorVersion: 'v1',
          schemaVersion: 1,
          policyVersion:
            typeof sessionVersions.policyVersion === 'string'
              ? sessionVersions.policyVersion
              : 'capture.policy.v1',
          promptVersion:
            typeof sessionVersions.promptVersion === 'string'
              ? sessionVersions.promptVersion
              : 'capture-intent.v1',
          kbVersion:
            typeof sessionVersions.kbVersion === 'string'
              ? sessionVersions.kbVersion
              : 'none',
          committedAt: new Date(),
        },
      });
      await tx.entityDraft.updateMany({
        where: { sessionId },
        data: { status: 'COMMITTED' },
      });
      await tx.captureSession.update({
        where: { id: sessionId },
        data: { state: 'DONE', lastActivityAt: new Date() },
      });
      await outbox.add(tx, {
        type: 'capture.committed',
        aggregateId: sessionId,
        householdId: actor.householdId,
        payload: {
          sessionId,
          commitId,
          createdRefs,
          summary: describeDrafts(drafts),
          ...(householdPatch
            ? {
                householdProfile: {
                  changedFields: Object.keys(householdPatch),
                },
              }
            : {}),
        },
      });
      return createdCommit;
    });
    if (drafts.some((draft) => draft.entityType === 'CARE_PLAN')) {
      await carePlanning.triggerDueReminders();
    }
    return presentCaptureCommit(commit);
  } catch (error) {
    if (
      error instanceof DomainError &&
      error.code === 'DRAFT_VERSION_CONFLICT'
    ) {
      throw await captureDraftVersionConflict(repo, sessionId);
    }
    if (isUniqueViolation(error)) {
      const raced = await repo.findCommitByKey(input.idempotencyKey);
      if (raced && raced.householdId === actor.householdId) {
        return presentCaptureCommit(raced);
      }
      if (raced) {
        throw notFound(
          'CAPTURE_SESSION_NOT_FOUND',
          'Không tìm thấy phiên nhập liệu.',
        );
      }
      throw conflict('IDEMPOTENCY_KEY_REUSED', 'Idempotency key đã được dùng.');
    }
    throw error;
  }
}
