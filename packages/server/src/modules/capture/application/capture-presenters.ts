import type {
  CaptureCommit,
  CaptureSession,
  CaptureTurn,
  EntityDraft,
} from '@prisma/client';
import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import type { HouseholdService } from '../../access-household/application/household.service.js';
import type { ExistingHouseholdProfile } from '../domain/household-planner.js';
import {
  asArray,
  asRecord,
  asStringArray,
} from './drafting/capture-support.js';

export async function householdSnapshot(
  households: HouseholdService,
  householdId: string,
): Promise<ExistingHouseholdProfile> {
  const { household } = await households.getHousehold(householdId);
  return {
    displayName: household.displayName,
    provinceCode: household.provinceCode,
    communeCode: household.communeCode,
    goals: household.goals ?? [],
    sensitiveGroups: household.sensitiveGroups ?? [],
  };
}

export function latestAssistantOptions(
  turns: CaptureTurn[],
): Array<{ value: string; label: string }> {
  const latest = [...turns].reverse().find((turn) => turn.role === 'ASSISTANT');
  const meta = asRecord(latest?.extractedSlots);
  if (!Array.isArray(meta.options)) return [];
  return meta.options
    .map((option) => asRecord(option))
    .filter((option) => Object.keys(option).length > 0)
    .map((option) => ({
      value: String(option.value ?? ''),
      label: String(option.label ?? option.value ?? ''),
    }))
    .filter((option) => option.value || option.label);
}

export function missingSlotLabels(missing: string[]): string {
  const labels: Record<string, string> = {
    householdLocation: 'địa bàn (tỉnh/thành và xã/phường)',
    householdProfileUpdate: 'nội dung cần sửa',
    species: 'loài cây/con',
    farmName: 'tên vườn',
    location: 'tỉnh và xã của vườn',
    productionStart: 'ngày bắt đầu',
    productionScale: 'quy mô',
    displayName: 'họ tên',
    goals: 'mục tiêu',
    sensitiveGroups: 'nhóm cần chú ý',
    harvestQuantity: 'sản lượng',
    harvestQuality: 'chất lượng',
    careTaskLink: 'việc trong lịch',
    plannedStart: 'ngày dự kiến trồng',
  };
  return [...new Set(missing.map((slot) => labels[slot] ?? slot))].join(', ');
}

export function householdProvinceHint(
  drafts: CaptureDraftInput[],
  existing?: ExistingHouseholdProfile,
): string | undefined {
  const householdDraft = drafts.find(
    (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
  );
  const draftProvince =
    typeof householdDraft?.payload.provinceCode === 'string'
      ? householdDraft.payload.provinceCode.trim()
      : '';
  if (draftProvince) return draftProvince.toUpperCase();
  const existingProvince =
    typeof existing?.provinceCode === 'string'
      ? existing.provinceCode.trim()
      : '';
  return existingProvince ? existingProvince.toUpperCase() : undefined;
}

export function presentCaptureSession(
  session: CaptureSession,
  turns: CaptureTurn[],
  drafts: EntityDraft[],
  latestAssistantQuestion?: string,
) {
  const latestAssistant = [...turns]
    .reverse()
    .find((turn) => turn.role === 'ASSISTANT');
  const assistantMeta = asRecord(latestAssistant?.extractedSlots);
  return {
    sessionId: session.id,
    state: session.state,
    draftVersion: session.draftVersion,
    schemaVersion: session.schemaVersion,
    conversationId: session.conversationId,
    context: asRecord(session.context),
    expiresAt: session.expiresAt,
    discardReason: session.discardReason,
    assistantQuestion:
      latestAssistantQuestion ?? latestAssistant?.assistantQuestion ?? null,
    options: Array.isArray(assistantMeta.options) ? assistantMeta.options : [],
    drafts: drafts.map((draft) => ({
      draftId: draft.id,
      operation: draft.operation,
      entityType: draft.entityType,
      targetId: draft.targetId,
      baseVersion: draft.baseVersion,
      payload: asRecord(draft.payload),
      fieldProvenance: asArray(draft.fieldProvenance),
      missingRequired: asStringArray(draft.missingRequired),
      missingRecommended: asStringArray(draft.missingRecommended),
      warnings: asStringArray(draft.warnings),
      status: draft.status,
    })),
    turns: turns.map((turn) => ({
      turnId: turn.id,
      role: turn.role,
      modality: turn.modality,
      text: turn.normalizedText ?? turn.transcript ?? null,
      assistantQuestion: turn.assistantQuestion ?? null,
      createdAt: turn.createdAt,
    })),
  };
}

export function presentCaptureCommit(commit: CaptureCommit) {
  return {
    commitId: commit.id,
    sessionId: commit.sessionId,
    status: commit.status,
    createdRefs: asArray(commit.createdRefs),
    idempotencyKey: commit.idempotencyKey,
    accountId: commit.accountId,
    policyVersion: commit.policyVersion,
    promptVersion: commit.promptVersion,
    kbVersion: commit.kbVersion,
    committedAt: commit.committedAt,
  };
}
