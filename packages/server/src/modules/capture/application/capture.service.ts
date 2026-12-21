import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CaptureCommit,
  CaptureSession,
  CaptureTurn,
  EntityDraft,
  EventType,
  OutputType,
  Prisma,
  SafetyCheck,
  SafetyWindow,
} from '@prisma/client';
import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  DomainError,
  notFound,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import {
  HOUSEHOLD_PROFILE_ERRORS,
  HOUSEHOLD_PROFILE_FIELDS,
  HOUSEHOLD_PROFILE_MAX_CHIPS,
  HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
} from '../../../shared/household-profile.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { normalizeHouseholdProfilePatch } from '../../access-household/domain/household.js';

import type {
  IntentExtractionPort,
  IntentExtractionResult,
} from '../../ai-gateway/domain/ai.ports.js';
import { INTENT_EXTRACTION_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { isPreActionCareTaskType } from '../../care-planning/domain/care-planning.js';
import { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import type {
  BundleDraft,
  CreatedRef,
} from '../../farm-records/domain/farm-records.contract.js';
import { assertEventAllowed } from '../../farm-records/domain/farm-records.js';
import { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import {
  ReferenceCatalogService,
  type SpeciesCandidate,
} from '../../knowledge/application/reference-catalog.service.js';
import type { PreparedApplication } from '../../safety-decision/application/safety-decision.service.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import { REASON } from '../../safety-decision/domain/safety-policy.js';
import {
  CAPTURE_REPOSITORY,
  type CaptureRepository,
} from '../domain/capture.repository.js';
import {
  type CaptureIntentCode,
  type CaptureSessionContext,
  speciesCatalogStatus,
} from '../domain/capture.types.js';
import { assertTransition } from '../domain/capture-state-machine.js';
import {
  askForMissingSlot,
  assertValidDrafts,
  assertValidHouseholdLocations,
  computeMissingRequired,
  isAllowedIntent,
  recomputeMissingRequired,
} from '../domain/draft-validator.js';
import {
  askedSlotFromTurns,
  countQuestionTurns,
  type ExistingHouseholdProfile,
  type HouseholdProfileFieldFocus,
  hasDeferredSlot,
  householdIntentOf,
  isCancelReplyText,
  isDeferReplyText,
  markSlotDeferred,
  nextHouseholdQuestionSlot,
  questionLimitForIntent,
  resolveHouseholdProfileFieldSelection,
  sameHouseholdValue,
} from '../domain/household-planner.js';

import { CaptureDraftBuilder } from './capture-draft-builder.js';
import {
  asArray,
  asRecord,
  asStringArray,
  canonicalGoalValues,
  canonicalSensitiveGroupValues,
  carePlanUnitId,
  compactContext,
  describeDrafts,
  draftsToInputs,
  invalidateCropDependents,
  isUniqueViolation,
  removeDraftField,
  SITE_TYPE_LABEL,
  setNestedValue,
  setProfileDraftField,
  siteDraftForUnit,
} from './capture-support.js';

const CARE_TASK_APPLICATION_EVENTS: Record<string, EventType> = {
  fertilize: 'FERTILIZING',
  fertilizing: 'FERTILIZING',
  spray: 'PESTICIDE_APPLICATION',
  pesticide_application: 'PESTICIDE_APPLICATION',
  vaccination: 'VACCINATION',
  vaccine: 'VACCINATION',
  medicine: 'PESTICIDE_APPLICATION',
};

@Injectable()
export class CaptureService {
  private readonly drafts: CaptureDraftBuilder;

  constructor(
    @Inject(CAPTURE_REPOSITORY)
    private readonly repo: CaptureRepository,
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly config: ConfigService,
    @Inject(INTENT_EXTRACTION_PORT)
    private readonly ai: IntentExtractionPort,
    private readonly catalog: ReferenceCatalogService,
    private readonly households: HouseholdService,
    private readonly records: FarmRecordsService,
    private readonly carePlanning: CarePlanningService,
    private readonly products: ProductCatalogService,
    private readonly safety: SafetyDecisionService,
  ) {
    this.drafts = new CaptureDraftBuilder(
      catalog,
      products,
      carePlanning,
      records,
      households,
    );
  }

  private async householdSnapshot(
    householdId: string,
  ): Promise<ExistingHouseholdProfile> {
    const { household } = await this.households.getHousehold(householdId);
    return {
      displayName: household.displayName,
      provinceCode: household.provinceCode,
      communeCode: household.communeCode,
      goals: household.goals ?? [],
      sensitiveGroups: household.sensitiveGroups ?? [],
    };
  }

  private latestAskedSlot(turns: CaptureTurn[]): string | undefined {
    return askedSlotFromTurns(
      turns.map((turn) => ({
        role: turn.role,
        extractedSlots: turn.extractedSlots,
      })),
    );
  }

  private missingSlotLabels(missing: string[]): string {
    const labels: Record<string, string> = {
      householdLocation: 'địa bàn (tỉnh/thành và xã/phường)',
      householdProfileUpdate: 'nội dung cần sửa',
      species: 'loài cây/con',
      productionStart: 'ngày bắt đầu',
      productionScale: 'quy mô',
      displayName: 'họ tên',
      goals: 'mục tiêu',
      sensitiveGroups: 'nhóm cần chú ý',
    };
    return [...new Set(missing.map((slot) => labels[slot] ?? slot))].join(', ');
  }

  private async respondWithPlan(
    actor: { householdId: string },
    session: CaptureSession,
    turns: CaptureTurn[],
    nextDrafts: CaptureDraftInput[],
    input: {
      text: string;
      modality: 'TEXT' | 'VOICE' | 'CHIP';
      changed: boolean;
      missing: string[];
      existingHousehold: ExistingHouseholdProfile;
      speciesHints: SpeciesCandidate[];
      qAsked: number;
      pendingField?: HouseholdProfileFieldFocus;
    },
  ) {
    const { modality, text, changed, existingHousehold, speciesHints, qAsked } =
      input;
    const missing = [...input.missing];
    const sessionId = session.id;
    const householdIntent = householdIntentOf(nextDrafts);
    const qLimit = questionLimitForIntent(householdIntent);

    if (householdIntent && qLimit !== null) {
      const candidate =
        input.pendingField ??
        nextHouseholdQuestionSlot(nextDrafts, existingHousehold, qAsked > 0);
      if (candidate && qAsked < qLimit) {
        const options = await this.optionsForMissing(
          actor.householdId,
          [candidate, ...missing],
          carePlanUnitId(nextDrafts),
          speciesHints,
          this.householdProvinceHint(nextDrafts, existingHousehold),
        );
        const prompt = askForMissingSlot([candidate], options);
        if (session.state !== 'CLARIFYING' && session.state !== 'COLLECTING') {
          assertTransition(session.state, 'CLARIFYING');
        }
        const saved = await this.persistDrafts(sessionId, nextDrafts, 'DRAFT');
        const nextVersion = changed
          ? session.draftVersion + 1
          : session.draftVersion;
        const updated = await this.repo.updateSession(sessionId, {
          state: 'CLARIFYING',
          draftVersion: nextVersion,
          lastActivityAt: new Date(),
        });
        await this.appendAssistant(
          sessionId,
          turns.length + 1,
          prompt.question,
          prompt.options,
          existingHousehold.displayName,
          { slot: candidate },
        );
        return this.present(
          updated,
          await this.repo.listTurns(sessionId),
          saved,
          prompt.question,
        );
      }
      if (missing.length > 0) {
        const deferredMissing = missing.every((slot) =>
          hasDeferredSlot(nextDrafts, slot),
        );
        const remaining = missing.filter(
          (slot) => !hasDeferredSlot(nextDrafts, slot),
        );
        const labels = this.missingSlotLabels(
          deferredMissing
            ? missing
            : remaining.length > 0
              ? remaining
              : missing,
        );
        const assistantQuestion = deferredMissing
          ? `Mình để lại sau: ${labels} (?). Bạn có thể bổ sung khi sẵn sàng.`
          : `Mình đã hỏi tối đa ${qLimit} câu. Bạn bổ sung thêm: ${labels} (?).`;
        const options = deferredMissing
          ? []
          : await this.optionsForMissing(
              actor.householdId,
              remaining.length > 0 ? remaining : missing,
              carePlanUnitId(nextDrafts),
              speciesHints,
              this.householdProvinceHint(nextDrafts, existingHousehold),
            );
        if (session.state !== 'CLARIFYING' && session.state !== 'COLLECTING') {
          assertTransition(session.state, 'CLARIFYING');
        }
        const saved = await this.persistDrafts(sessionId, nextDrafts, 'DRAFT');
        const nextVersion = changed
          ? session.draftVersion + 1
          : session.draftVersion;
        const updated = await this.repo.updateSession(sessionId, {
          state: 'CLARIFYING',
          draftVersion: nextVersion,
          lastActivityAt: new Date(),
        });
        await this.appendAssistant(
          sessionId,
          turns.length + 1,
          assistantQuestion,
          options,
          existingHousehold.displayName,
        );
        return this.present(
          updated,
          await this.repo.listTurns(sessionId),
          saved,
          assistantQuestion,
        );
      }
      const prompt = describeDrafts(nextDrafts);
      if (session.state !== 'CONFIRMING') {
        assertTransition(session.state, 'CONFIRMING');
      }
      const saved = await this.persistDrafts(
        sessionId,
        nextDrafts,
        'AWAITING_CONFIRM',
      );
      const nextVersion = changed
        ? session.draftVersion + 1
        : session.draftVersion;
      const updated = await this.repo.updateSession(sessionId, {
        state: 'CONFIRMING',
        draftVersion: nextVersion,
        lastActivityAt: new Date(),
      });
      await this.appendAssistant(
        sessionId,
        turns.length + 1,
        prompt,
        [],
        existingHousehold.displayName,
      );
      return this.present(
        updated,
        await this.repo.listTurns(sessionId),
        saved,
        prompt,
      );
    }

    const options =
      missing.length > 0
        ? await this.optionsForMissing(
            actor.householdId,
            missing,
            carePlanUnitId(nextDrafts),
            speciesHints,
            this.householdProvinceHint(nextDrafts, existingHousehold),
          )
        : [];
    if (missing.length === 0) {
      const prompt = describeDrafts(nextDrafts);
      if (session.state !== 'CONFIRMING') {
        assertTransition(session.state, 'CONFIRMING');
      }
      const saved = await this.persistDrafts(
        sessionId,
        nextDrafts,
        'AWAITING_CONFIRM',
      );
      const nextVersion = changed
        ? session.draftVersion + 1
        : session.draftVersion;
      const updated = await this.repo.updateSession(sessionId, {
        state: 'CONFIRMING',
        draftVersion: nextVersion,
        lastActivityAt: new Date(),
      });
      await this.appendAssistant(
        sessionId,
        turns.length + 1,
        prompt,
        [],
        existingHousehold.displayName,
      );
      return this.present(
        updated,
        await this.repo.listTurns(sessionId),
        saved,
        prompt,
      );
    }
    const missingPrompt = askForMissingSlot(missing, options);
    const assistantQuestion =
      missing[0] === 'species' && speciesHints[0] && modality !== 'CHIP'
        ? `Bạn vừa nói "${text.trim().replace(/\s+/g, ' ').slice(0, 80)}" — có phải bạn muốn trồng ${speciesHints[0].name} không?`
        : missingPrompt.question;
    if (session.state !== 'CLARIFYING' && session.state !== 'COLLECTING') {
      assertTransition(session.state, 'CLARIFYING');
    }
    const saved = await this.persistDrafts(sessionId, nextDrafts, 'DRAFT');
    const nextVersion = changed
      ? session.draftVersion + 1
      : session.draftVersion;
    const updated = await this.repo.updateSession(sessionId, {
      state: 'CLARIFYING',
      draftVersion: nextVersion,
      lastActivityAt: new Date(),
    });
    await this.appendAssistant(
      sessionId,
      turns.length + 1,
      assistantQuestion,
      missingPrompt.options,
      existingHousehold.displayName,
    );
    return this.present(
      updated,
      await this.repo.listTurns(sessionId),
      saved,
      assistantQuestion,
    );
  }

  async createSession(
    actor: { householdId: string; accountId: string },
    context: CaptureSessionContext,
    options?: { conversationId?: string },
  ) {
    const ttlMinutes =
      this.config.get<number>('CAPTURE_SESSION_TTL_MINUTES') ?? 60;
    const conversationId = options?.conversationId ?? context.conversationId;
    await this.assertConversationOwned(actor.householdId, conversationId);
    const session = await this.repo.createSession({
      householdId: actor.householdId,
      accountId: actor.accountId,
      conversationId,
      context: compactContext(context) as Record<string, unknown>,
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
    });
    return this.present(session, [], []);
  }

  async createProposalSession(
    actor: { householdId: string; accountId: string },
    input: {
      conversationId: string;
      context: CaptureSessionContext;
      drafts: CaptureDraftInput[];
      question: string;
    },
  ) {
    const existingHousehold = await this.householdSnapshot(actor.householdId);
    assertValidDrafts(input.drafts, {
      allowMissingRequired: true,
      existingHousehold,
    });
    await this.assertHouseholdLocations(input.drafts);
    await this.assertConversationOwned(actor.householdId, input.conversationId);
    const ttlMinutes =
      this.config.get<number>('CAPTURE_SESSION_TTL_MINUTES') ?? 60;
    const session = await this.repo.createSession({
      householdId: actor.householdId,
      accountId: actor.accountId,
      conversationId: input.conversationId,
      context: compactContext({
        ...input.context,
        conversationId: input.conversationId,
      }) as Record<string, unknown>,
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
    });
    for (const draft of input.drafts) {
      draft.status = 'AWAITING_CONFIRM';
    }
    recomputeMissingRequired(input.drafts, existingHousehold);
    const missing = computeMissingRequired(input.drafts);
    if (missing.length > 0) {
      const savedDrafts = await this.persistDrafts(
        session.id,
        input.drafts,
        'DRAFT',
      );
      const updated = await this.repo.updateSession(session.id, {
        state: 'CLARIFYING',
        draftVersion: 1,
        lastActivityAt: new Date(),
      });
      const candidate = householdIntentOf(input.drafts)
        ? nextHouseholdQuestionSlot(input.drafts, existingHousehold)
        : null;
      const slot = candidate ?? missing[0] ?? '';
      const prompt = askForMissingSlot(
        [slot],
        await this.optionsForMissing(
          actor.householdId,
          [slot, ...missing],
          carePlanUnitId(input.drafts),
          [],
          this.householdProvinceHint(input.drafts, existingHousehold),
        ),
      );
      await this.appendAssistant(
        session.id,
        0,
        prompt.question,
        prompt.options,
        existingHousehold.displayName,
        householdIntentOf(input.drafts) ? { slot } : undefined,
      );
      return this.present(
        updated,
        await this.repo.listTurns(session.id),
        savedDrafts,
        prompt.question,
      );
    }
    const savedDrafts = await this.persistDrafts(
      session.id,
      input.drafts,
      'AWAITING_CONFIRM',
    );
    const updated = await this.repo.updateSession(session.id, {
      state: 'CONFIRMING',
      draftVersion: 1,
      lastActivityAt: new Date(),
    });
    await this.appendAssistant(
      session.id,
      0,
      input.question,
      [],
      existingHousehold.displayName,
    );
    return this.present(
      updated,
      await this.repo.listTurns(session.id),
      savedDrafts,
      input.question,
    );
  }

  private async assertConversationOwned(
    householdId: string,
    conversationId: string | undefined,
  ): Promise<void> {
    if (!conversationId) return;
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, householdId },
    });
    if (!conversation) {
      throw notFound(
        'CONVERSATION_NOT_FOUND',
        'Không tìm thấy cuộc trò chuyện.',
      );
    }
  }

  async getConversationIdForSession(
    actor: { householdId: string },
    sessionId: string,
  ): Promise<string | null> {
    const session = await this.repo.findSessionById(sessionId);
    if (!session || session.householdId !== actor.householdId) {
      throw notFound(
        'CAPTURE_SESSION_NOT_FOUND',
        'Không tìm thấy phiên nhập liệu.',
      );
    }
    return session.conversationId;
  }

  async findContinuableSession(
    actor: { householdId: string },
    conversationId: string,
    captureSessionId?: string,
    options?: { includeDraftEntityTypes?: boolean },
  ): Promise<{ sessionId: string; draftEntityTypes?: string[] } | null> {
    const session = captureSessionId
      ? await this.repo.findSessionById(captureSessionId)
      : await this.repo.findOpenSessionByConversation(conversationId);
    if (!session) {
      if (captureSessionId) {
        throw notFound(
          'CAPTURE_SESSION_NOT_FOUND',
          'Không tìm thấy phiên nhập liệu.',
        );
      }
      return null;
    }
    if (
      session.householdId !== actor.householdId ||
      (session.conversationId && session.conversationId !== conversationId)
    ) {
      throw notFound(
        'CAPTURE_SESSION_NOT_FOUND',
        'Không tìm thấy phiên nhập liệu.',
      );
    }
    if (!['COLLECTING', 'CLARIFYING', 'CONFIRMING'].includes(session.state)) {
      return null;
    }
    const current = await this.expireIfNeeded(session);
    if (current.state === 'DISCARDED') return null;
    if (options?.includeDraftEntityTypes) {
      const drafts = await this.repo.listDrafts(current.id);
      return {
        sessionId: current.id,
        draftEntityTypes: [...new Set(drafts.map((draft) => draft.entityType))],
      };
    }
    return { sessionId: current.id };
  }

  async getSession(actor: { householdId: string }, sessionId: string) {
    const session = await this.requireSession(actor, sessionId);
    const current = await this.expireIfNeeded(session);
    const [turns, drafts] = await Promise.all([
      this.repo.listTurns(sessionId),
      this.repo.listDrafts(sessionId),
    ]);
    return this.present(current, turns, drafts);
  }

  async submitTurn(
    actor: { householdId: string },
    sessionId: string,
    input: {
      clientTurnId?: string;
      text?: string;
      transcript?: string;
      modality?: 'TEXT' | 'VOICE' | 'CHIP';
      chip?: { slot: string; value: unknown; label?: string };
    },
    turnOptions?: {
      preExtracted?: IntentExtractionResult;
      skipUserTurn?: boolean;
      auditVersions?: {
        policyVersion?: string;
        promptVersion?: string;
        kbVersion?: string;
        modelVersion?: string;
      };
    },
  ) {
    let session = await this.requireSession(actor, sessionId);
    if (input.clientTurnId) {
      const existing = await this.repo.findTurnByClientTurnId(
        sessionId,
        input.clientTurnId,
      );
      if (existing) {
        return this.getSession(actor, sessionId);
      }
    }
    if (session.state === 'DONE' || session.state === 'DISCARDED') {
      throw conflict('SESSION_CLOSED', 'Phiên nhập liệu đã kết thúc.');
    }
    if (session.state === 'COMMITTING') {
      throw conflict('SESSION_COMMITTING', 'Phiên đang được lưu.');
    }
    session = await this.expireIfNeeded(session);
    if (session.state === 'DISCARDED') {
      throw conflict('SESSION_EXPIRED', 'Phiên nhập liệu đã hết hạn.');
    }

    const turns = await this.repo.listTurns(sessionId);
    const previousOptions = this.latestAssistantOptions(turns);
    const currentDrafts = await this.repo.listDrafts(sessionId);
    const modality = input.modality ?? (input.transcript ? 'VOICE' : 'TEXT');
    const text = (
      input.text ??
      input.transcript ??
      (input.chip?.label as string | undefined) ??
      ''
    ).trim();
    if (!text && !input.chip) {
      throw badRequest(
        'TURN_CONTENT_REQUIRED',
        'Cần gửi nội dung lời nói, văn bản hoặc lựa chọn chip.',
      );
    }

    const existingHousehold = await this.householdSnapshot(actor.householdId);
    if (!turnOptions?.skipUserTurn) {
      await this.repo.addTurn({
        sessionId,
        clientTurnId: input.clientTurnId,
        turnIndex: turns.length,
        role: 'USER',
        modality: input.chip ? 'CHIP' : modality,
        transcript: modality === 'VOICE' ? text || undefined : undefined,
        normalizedText: text || undefined,
        extractedSlots: input.chip ? input.chip : undefined,
        redactNames: [existingHousehold.displayName],
      });
    }

    const units = await this.loadUnits(actor.householdId);
    const context = await this.sanitizeSessionContext(
      actor.householdId,
      asRecord(session.context) as CaptureSessionContext,
      units,
    );
    const source = modality === 'VOICE' ? 'user_voice' : 'user_text';
    const askedSlot = this.latestAskedSlot(turns);
    const qAsked = countQuestionTurns(
      turns.map((turn) => ({
        role: turn.role,
        extractedSlots: turn.extractedSlots,
      })),
    );
    let nextDrafts: CaptureDraftInput[] = draftsToInputs(currentDrafts);
    let warnings: string[] = [];
    let changed = false;
    let blockedOnly = false;
    let assistantQuestion = '';
    let options: Array<{ value: string; label: string }> = [];
    let skipHandled = false;
    let pendingField: HouseholdProfileFieldFocus | undefined;
    const preMissing = computeMissingRequired(nextDrafts);
    const expectingUpdateField =
      askedSlot === 'householdProfileUpdate' ||
      (!askedSlot && preMissing.includes('householdProfileUpdate'));

    if (input.chip) {
      const chipSlotKey = String(input.chip.slot ?? '')
        .trim()
        .toLowerCase();
      const selectedField =
        expectingUpdateField || chipSlotKey === 'householdprofileupdate'
          ? resolveHouseholdProfileFieldSelection(
              input.chip.value,
              input.chip.label,
              previousOptions,
            )
          : undefined;
      if (selectedField) {
        pendingField = selectedField;
        changed = true;
      } else {
        const applied = await this.drafts.applyChip(
          nextDrafts,
          input.chip,
          actor.householdId,
          existingHousehold,
          askedSlot,
          previousOptions,
        );
        if (applied) {
          changed = true;
          recomputeMissingRequired(nextDrafts, existingHousehold);
        }
      }
    } else {
      if (nextDrafts.length > 0 && isCancelReplyText(text)) {
        return this.cancel(actor, sessionId);
      }
      if (nextDrafts.length > 0 && isDeferReplyText(text)) {
        const currentMissing = computeMissingRequired(nextDrafts);
        const target =
          askedSlot ??
          currentMissing[0] ??
          nextHouseholdQuestionSlot(nextDrafts, existingHousehold) ??
          undefined;
        if (target) {
          recomputeMissingRequired(nextDrafts, existingHousehold);
          changed = markSlotDeferred(nextDrafts, target, text);
          skipHandled = true;
          if (changed) recomputeMissingRequired(nextDrafts, existingHousehold);
        }
      }
      if (!skipHandled && expectingUpdateField) {
        const selectedField = resolveHouseholdProfileFieldSelection(
          text,
          undefined,
          previousOptions,
        );
        if (selectedField) {
          pendingField = selectedField;
          changed = true;
          skipHandled = true;
        }
      }
      if (!skipHandled) {
        const extraction =
          turnOptions?.preExtracted ??
          (await this.ai.extract(text, {
            householdId: actor.householdId,
            ...(session.conversationId
              ? { conversationId: session.conversationId }
              : {}),
            policyVersion: 'capture.policy.v1',
            kbVersion: 'none',
          }));
        await this.recordAuditVersions(sessionId, {
          policyVersion: turnOptions?.auditVersions?.policyVersion,
          promptVersion:
            turnOptions?.auditVersions?.promptVersion ??
            extraction.promptVersion,
          kbVersion: turnOptions?.auditVersions?.kbVersion,
          modelVersion:
            turnOptions?.auditVersions?.modelVersion ?? extraction.modelVersion,
        });
        const safe = extraction.items.filter((item) =>
          isAllowedIntent(item.intent),
        );
        const blocked = extraction.items.filter(
          (item) => !isAllowedIntent(item.intent),
        );
        warnings = blocked.map(
          () => 'Yêu cầu này chưa được hỗ trợ nên chưa được lưu.',
        );

        const hasHouseholdDraft = nextDrafts.some(
          (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
        );
        const existingIntents = new Set(
          nextDrafts.map((draft) => String(draft.payload.intent ?? '')),
        );
        const repliesToExisting =
          nextDrafts.length > 0 &&
          safe.some((item) => existingIntents.has(item.intent));
        // Fill the awaiting draft first when this is a clarification reply.
        // Only start replacing it with a new intent if the reply did not apply.
        const appliedClarification =
          nextDrafts.length > 0
            ? await this.drafts.applyClarificationReply(
                nextDrafts,
                text,
                source,
                units,
                extraction.items,
                actor.householdId,
                previousOptions,
                existingHousehold,
                askedSlot,
              )
            : false;
        if (appliedClarification) {
          changed = true;
        } else if (
          safe.length > 0 &&
          !hasHouseholdDraft &&
          !repliesToExisting
        ) {
          nextDrafts = [];
          for (const item of safe) {
            const built = await this.drafts.buildDrafts({
              text,
              item,
              intent: item.intent as CaptureIntentCode,
              source,
              confidence: item.confidence,
              sessionContext: context,
              householdId: actor.householdId,
              modality,
              units,
              existingHousehold,
            });
            nextDrafts.push(...built);
          }
          for (const draft of nextDrafts) {
            draft.warnings.push(...warnings);
          }
          changed = true;
        } else if (safe.length > 0 && hasHouseholdDraft) {
          changed = false;
        } else if (blocked.length > 0 && nextDrafts.length === 0) {
          blockedOnly = true;
        } else if (nextDrafts.length > 0) {
          changed = false;
        }

        if (!changed && !blockedOnly && nextDrafts.length === 0) {
          assistantQuestion =
            'Mình chưa nghe rõ việc bạn muốn làm. Bạn muốn trồng cây hay ghi chăm sóc?';
          options = [
            { value: 'trồng cây', label: 'Trồng cây' },
            { value: 'ghi chăm sóc', label: 'Ghi chăm sóc' },
          ];
          const nextState = 'CLARIFYING' as const;
          if (session.state !== nextState)
            assertTransition(session.state, nextState);
          session = await this.repo.updateSession(sessionId, {
            state: nextState,
            lastActivityAt: new Date(),
          });
          await this.appendAssistant(
            sessionId,
            turns.length + 1,
            assistantQuestion,
            options,
            existingHousehold.displayName,
          );
          return this.getSession(actor, sessionId);
        }
      }
    }

    if (blockedOnly && nextDrafts.length === 0) {
      const clarification =
        'Mình chưa hỗ trợ việc ghi này ở phiên bản hiện tại. Bạn có thể ghi nhật ký chăm sóc hoặc ghi nhận bón/phun với sản phẩm đã có trong danh mục.';
      if (session.state !== 'CLARIFYING') {
        assertTransition(session.state, 'CLARIFYING');
      }
      session = await this.repo.updateSession(sessionId, {
        state: 'CLARIFYING',
        lastActivityAt: new Date(),
      });
      await this.appendAssistant(
        sessionId,
        turns.length + 1,
        clarification,
        [],
        existingHousehold.displayName,
      );
      return this.getSession(actor, sessionId);
    }

    if (nextDrafts.length > 0) {
      recomputeMissingRequired(nextDrafts, existingHousehold);
    }
    await this.assertHouseholdLocations(nextDrafts);
    const missing = computeMissingRequired(nextDrafts);
    const speciesHints =
      nextDrafts.length > 0 &&
      missing.includes('species') &&
      modality !== 'CHIP' &&
      text.trim()
        ? await this.catalog.suggestSpecies(text, 3)
        : [];
    if (nextDrafts.length > 0) {
      return this.respondWithPlan(actor, session, turns, nextDrafts, {
        text,
        modality,
        changed,
        missing,
        existingHousehold,
        speciesHints,
        qAsked,
        pendingField,
      });
    }

    const currentTurns = await this.repo.listTurns(sessionId);
    return this.present(session, currentTurns, currentDrafts);
  }

  async correctField(
    actor: { householdId: string },
    sessionId: string,
    input: {
      draftId: string;
      path: string;
      value: unknown;
      source?: 'user_text' | 'user_chip' | 'user_voice';
    },
  ) {
    const session = await this.requireSession(actor, sessionId);
    if (!['CLARIFYING', 'CONFIRMING'].includes(session.state)) {
      throw conflict(
        'SESSION_NOT_EDITABLE',
        'Không thể sửa bản nháp ở trạng thái hiện tại.',
      );
    }
    const drafts = await this.repo.listDrafts(sessionId);
    const target = drafts.find((draft) => draft.id === input.draftId);
    if (!target) {
      throw notFound('DRAFT_NOT_FOUND', 'Không tìm thấy bản nháp.');
    }
    const inputs = draftsToInputs(drafts);
    const targetInput = inputs.find((draft) => draft.id === input.draftId);
    if (!targetInput) {
      throw notFound('DRAFT_NOT_FOUND', 'Không tìm thấy bản nháp.');
    }
    const source = input.source ?? 'user_text';
    const existingHousehold = await this.householdSnapshot(actor.householdId);
    if (targetInput.entityType === 'HOUSEHOLD_PROFILE') {
      const isHouseholdUpdate =
        targetInput.payload.intent === 'update_household_profile';
      const setHouseholdField = (
        path: string,
        value: unknown,
        status: FieldProvenance['status'] = 'confirmed',
      ): void => {
        if (
          isHouseholdUpdate &&
          sameHouseholdValue(path, value, existingHousehold)
        ) {
          removeDraftField(targetInput, path);
          return;
        }
        setProfileDraftField(targetInput, path, value, source, status);
      };
      const setHouseholdLocationPart = (path: string, value: string): void => {
        // Equal-to-existing clearing only applies to full location pairs or
        // non-location fields. A single component can still form a changed
        // province/commune pair with the other draft side.
        setProfileDraftField(targetInput, path, value, source, 'confirmed');
      };
      const setHouseholdPair = (pair: {
        provinceCode: string;
        communeCode: string;
      }): void => {
        if (
          isHouseholdUpdate &&
          sameHouseholdValue(
            'provinceCode',
            pair.provinceCode,
            existingHousehold,
          ) &&
          sameHouseholdValue('communeCode', pair.communeCode, existingHousehold)
        ) {
          removeDraftField(targetInput, 'provinceCode');
          removeDraftField(targetInput, 'communeCode');
          return;
        }
        setProfileDraftField(
          targetInput,
          'provinceCode',
          pair.provinceCode,
          source,
          'confirmed',
        );
        setProfileDraftField(
          targetInput,
          'communeCode',
          pair.communeCode,
          source,
          'confirmed',
        );
      };
      if (
        input.path === 'location' ||
        input.path === 'provinceCode' ||
        input.path === 'communeCode'
      ) {
        if (input.path === 'location' || typeof input.value === 'string') {
          const raw = String(input.value ?? '').trim();
          const looksLikeCodes =
            /^[A-Za-z0-9_-]+$/.test(raw) && raw.length <= 10;
          const pairMatch = /^([A-Za-z0-9]{1,10})\|([A-Za-z0-9]{1,10})$/.exec(
            raw,
          );
          if (input.path !== 'location' && looksLikeCodes) {
            setHouseholdLocationPart(input.path, raw.toUpperCase());
          } else {
            let resolved: { provinceCode: string; communeCode: string } | null =
              null;
            if (pairMatch?.[1] && pairMatch[2]) {
              if (
                await this.catalog.isLocationPairValid(
                  pairMatch[1],
                  pairMatch[2],
                )
              ) {
                resolved = {
                  provinceCode: pairMatch[1].toUpperCase(),
                  communeCode: pairMatch[2].toUpperCase(),
                };
              }
            } else {
              resolved = await this.drafts.resolveLocationFromText(raw);
            }
            if (!resolved) {
              const { code, message } =
                HOUSEHOLD_PROFILE_ERRORS.locationNotFound;
              throw badRequest(code, message);
            }
            setHouseholdPair(resolved);
          }
        } else {
          const { code, message } =
            HOUSEHOLD_PROFILE_ERRORS.locationCodeInvalid;
          throw badRequest(code, message);
        }
      } else if (input.path === 'goals') {
        const values = canonicalGoalValues(input.value);
        setHouseholdField(
          'goals',
          normalizeHouseholdProfilePatch({ goals: values }).goals ?? [],
        );
      } else if (input.path === 'sensitiveGroups') {
        const values = canonicalSensitiveGroupValues(input.value);
        setHouseholdField(
          'sensitiveGroups',
          normalizeHouseholdProfilePatch({ sensitiveGroups: values })
            .sensitiveGroups ?? [],
        );
      } else if (
        input.path === 'displayName' ||
        input.path === 'provinceCode' ||
        input.path === 'communeCode'
      ) {
        setHouseholdField(input.path, input.value);
      } else {
        const { code, message } = HOUSEHOLD_PROFILE_ERRORS.invalidField;
        throw badRequest(code, message);
      }
      recomputeMissingRequired(inputs, existingHousehold);
      // Continue through the shared persist/recompute block below.
    } else if (
      input.path === 'speciesId' &&
      targetInput.payload.intent === 'create_crop_planting'
    ) {
      const entries = await this.catalog.resolveAlias(String(input.value));
      const speciesEntry = entries.find((entry) => entry.kind === 'SPECIES');
      if (!speciesEntry) {
        throw badRequest(
          'SPECIES_NOT_FOUND',
          'Không tìm thấy loài trong danh mục.',
        );
      }
      invalidateCropDependents(inputs, targetInput, 'species');
      setProfileDraftField(
        targetInput,
        'speciesId',
        speciesEntry.code ?? speciesEntry.id,
        source,
        'confirmed',
        { confidence: 1, rawValue: input.value },
      );
      setProfileDraftField(
        targetInput,
        'speciesLabel',
        speciesEntry.name,
        source,
        'confirmed',
        { confidence: 1, rawValue: input.value },
      );
      targetInput.payload.catalogStatus = speciesCatalogStatus(true);
      const siteDraft = siteDraftForUnit(inputs, targetInput);
      if (siteDraft && typeof siteDraft.payload.siteType === 'string') {
        setProfileDraftField(
          siteDraft,
          'name',
          `${SITE_TYPE_LABEL[siteDraft.payload.siteType] ?? 'Luống'} ${speciesEntry.name}`,
          source,
          'confirmed',
          { confidence: 1, rawValue: input.value },
        );
      }
    } else {
      if (
        input.path === 'areaM2' ||
        input.path === 'stockCount' ||
        input.path === 'headCount'
      ) {
        invalidateCropDependents(inputs, targetInput, 'scale');
      } else if (input.path === 'speciesLabel') {
        invalidateCropDependents(inputs, targetInput, 'species');
      }
      setNestedValue(targetInput.payload, input.path, input.value);
      const existing = targetInput.fieldProvenance.find(
        (entry) => entry.path === input.path,
      );
      const entry: FieldProvenance = {
        path: input.path,
        value: input.value,
        source,
        status: 'confirmed',
      };
      if (existing) Object.assign(existing, entry);
      else targetInput.fieldProvenance.push(entry);
    }
    if (input.path === 'unitId') {
      delete targetInput.payload.siteId;
    }
    if (input.path === 'siteId') {
      delete targetInput.payload.unitId;
    }
    recomputeMissingRequired(inputs, existingHousehold);
    await this.assertHouseholdLocations(inputs);
    const missing = computeMissingRequired(inputs);
    const state = missing.length === 0 ? 'CONFIRMING' : 'CLARIFYING';
    if (session.state !== state) assertTransition(session.state, state);
    const nextVersion = session.draftVersion + 1;
    const updatedDrafts = await this.persistDrafts(
      sessionId,
      inputs,
      missing.length === 0 ? 'AWAITING_CONFIRM' : 'DRAFT',
    );
    const updated = await this.repo.updateSession(sessionId, {
      state,
      draftVersion: nextVersion,
      lastActivityAt: new Date(),
    });
    const turns = await this.repo.listTurns(sessionId);
    let question = '';
    let options: Array<{ value: string; label: string }> = [];
    if (missing.length > 0) {
      const householdIntent = householdIntentOf(inputs);
      const candidate = householdIntent
        ? nextHouseholdQuestionSlot(inputs, existingHousehold)
        : null;
      const slot = candidate ?? missing[0] ?? '';
      const prompt = askForMissingSlot(
        [slot],
        await this.optionsForMissing(
          actor.householdId,
          [slot, ...missing],
          carePlanUnitId(inputs),
          [],
          this.householdProvinceHint(inputs, existingHousehold),
        ),
      );
      question = prompt.question;
      options = prompt.options;
      await this.appendAssistant(
        sessionId,
        turns.length,
        question,
        options,
        existingHousehold.displayName,
        householdIntent ? { slot } : undefined,
      );
    } else {
      question = describeDrafts(inputs);
      await this.appendAssistant(
        sessionId,
        turns.length,
        question,
        [],
        existingHousehold.displayName,
      );
    }
    return this.present(
      updated,
      await this.repo.listTurns(sessionId),
      updatedDrafts,
      question,
    );
  }

  async confirm(
    actor: { householdId: string; accountId: string },
    sessionId: string,
    input: { draftVersion: number; idempotencyKey: string },
  ) {
    const existing = await this.repo.findCommitByKey(input.idempotencyKey);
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
      return this.presentCommit(existing);
    }

    const session = await this.requireSession(actor, sessionId);
    if (session.expiresAt < new Date()) {
      await this.repo.updateSession(sessionId, {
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
      throw await this.draftVersionConflict(sessionId);
    }
    const dbDrafts = await this.repo.listDrafts(sessionId);
    const drafts = draftsToInputs(dbDrafts);
    const { household } = await this.households.getHousehold(actor.householdId);
    const existingHousehold: ExistingHouseholdProfile = {
      displayName: household.displayName,
      provinceCode: household.provinceCode,
      communeCode: household.communeCode,
      goals: household.goals ?? [],
      sensitiveGroups: household.sensitiveGroups ?? [],
    };
    assertValidDrafts(drafts, { existingHousehold });
    await this.assertHouseholdLocations(drafts);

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
      const prepared = await this.safety.evaluateForCapture(actor.householdId, {
        unitId: typeof payload.unitId === 'string' ? payload.unitId : undefined,
        siteId: typeof payload.siteId === 'string' ? payload.siteId : undefined,
        productKey:
          typeof payload.productKey === 'string'
            ? payload.productKey
            : undefined,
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
      const blockingReasons: string[] = [
        REASON.PRODUCT_REQUIRED,
        REASON.PRODUCT_NOT_FOUND,
        REASON.PRODUCT_NOT_APPROVED,
        REASON.APPLIED_AT_REQUIRED,
        REASON.OUTPUT_TYPE_REQUIRED,
      ];
      const hasBlockingReason = prepared.decision.reasonCodes.some((code) =>
        blockingReasons.includes(code),
      );
      if (prepared.decision.verdict === 'C' || hasBlockingReason) {
        const rejectedCheck = await this.safety.recordRejectedCheck(actor, {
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
        draft.payload.timePrecision =
          prepared.decision.timePrecision ?? 'EXACT';
      }
      const careTaskId =
        typeof payload.careTaskId === 'string' && payload.careTaskId.trim()
          ? payload.careTaskId.trim()
          : undefined;
      if (careTaskId) {
        const careTask = await this.prisma.careTask.findFirst({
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
      const commit = await this.prisma.$transaction(async (tx) => {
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
          farmRefs = await this.records.commitCaptureBundle(tx, {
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
          const actionType = String(
            draft.payload.eventType ?? '',
          ).toUpperCase();
          const check = await this.safety.recordApplicationCheck(
            tx,
            actor.accountId,
            {
              householdId: actor.householdId,
              unitId,
              siteId,
              checkType: 'PRE_ACTION',
              actionType,
              sourceEventId: eventId,
              prepared,
            },
          );
          const window = await this.safety.openWindowForApplication(tx, {
            householdId: actor.householdId,
            unitId,
            sourceEventId: eventId,
            prepared,
          });
          await this.outbox.add(tx, {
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
            await this.outbox.add(tx, {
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
        for (const careDraft of careDrafts) {
          createdRefs.push(
            await this.carePlanning.commitCaptureDraft(tx, {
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
        await this.outbox.add(tx, {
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
        await this.carePlanning.triggerDueReminders();
      }
      return this.presentCommit(commit);
    } catch (error) {
      if (
        error instanceof DomainError &&
        error.code === 'DRAFT_VERSION_CONFLICT'
      ) {
        throw await this.draftVersionConflict(sessionId);
      }
      if (isUniqueViolation(error)) {
        const raced = await this.repo.findCommitByKey(input.idempotencyKey);
        if (raced && raced.householdId === actor.householdId) {
          return this.presentCommit(raced);
        }
        if (raced) {
          throw notFound(
            'CAPTURE_SESSION_NOT_FOUND',
            'Không tìm thấy phiên nhập liệu.',
          );
        }
        throw conflict(
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key đã được dùng.',
        );
      }
      throw error;
    }
  }

  async recordCareTaskApplication(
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
    const resolved = await this.carePlanning.resolveTaskForApplication(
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
    const prepared = await this.safety.evaluateForCapture(actor.householdId, {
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
      prepared.decision.reasonCodes.some((code) =>
        blockingReasons.includes(code),
      )
    ) {
      const rejected = await this.safety.recordRejectedCheck(actor, {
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
      const { check, window } = await this.prisma.$transaction(async (tx) => {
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
        const safetyCheck = await this.safety.recordApplicationCheck(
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
        const safetyWindow = await this.safety.openWindowForApplication(tx, {
          householdId: actor.householdId,
          unitId: resolved.unit.id,
          sourceEventId: event.id,
          prepared,
        });
        await this.carePlanning.completeTaskFromApplication(tx, {
          householdId: actor.householdId,
          actorId: actor.accountId,
          taskId: resolved.task.id,
          eventId: event.id,
          idempotencyKey: input.idempotencyKey,
          completedAt: now,
        });
        await this.emitApplicationSafetyOutbox(tx, {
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

  private async emitApplicationSafetyOutbox(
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
    await this.outbox.add(tx, {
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
      await this.outbox.add(tx, {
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

  async cancel(actor: { householdId: string }, sessionId: string) {
    const session = await this.requireSession(actor, sessionId);
    if (session.state === 'DONE') {
      throw conflict('SESSION_DONE', 'Phiên đã lưu, không thể hủy.');
    }
    if (session.state === 'DISCARDED') {
      return this.getSession(actor, sessionId);
    }
    await this.repo.updateSession(sessionId, {
      state: 'DISCARDED',
      discardReason: 'USER_CANCELLED',
      lastActivityAt: new Date(),
    });
    const drafts = await this.repo.listDrafts(sessionId);
    for (const draft of drafts) {
      await this.repo.updateDraft(draft.id, { status: 'DISCARDED' });
    }
    return this.getSession(actor, sessionId);
  }

  private householdProvinceHint(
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

  private async optionsForMissing(
    householdId: string,
    missing: string[],
    excludeUnitId?: string,
    speciesHints: SpeciesCandidate[] = [],
    provinceHint?: string,
  ): Promise<Array<{ value: string; label: string }>> {
    const first = missing[0];
    const templateOptions = (
      key: keyof typeof HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
    ) =>
      HOUSEHOLD_PROFILE_QUESTION_TEMPLATES[key].chips.map((chip) => ({
        value: chip.value,
        label: chip.label,
      }));
    const locationOptions = async () => {
      const provinceCode = provinceHint?.trim().toUpperCase();
      if (!provinceCode) return [];
      const [communes, provinces] = await Promise.all([
        this.catalog.list('COMMUNE'),
        this.catalog.list('PROVINCE'),
      ]);
      const provinceNames = new Map(
        provinces.map((entry) => [entry.code ?? '', entry.name]),
      );
      return communes
        .filter(
          (entry) =>
            (entry.parentCode ?? '').trim().toUpperCase() === provinceCode,
        )
        .slice(0, HOUSEHOLD_PROFILE_MAX_CHIPS)
        .map((entry) => ({
          value: `${entry.parentCode ?? ''}|${entry.code ?? ''}`,
          label: `${entry.name}${entry.parentCode && provinceNames.get(entry.parentCode) ? `, ${provinceNames.get(entry.parentCode)}` : ''}`,
        }));
    };
    if (first === 'householdLocation') {
      return locationOptions();
    }
    if (first === 'productionScale') return templateOptions('productionScale');
    if (first === 'productionStart') return templateOptions('productionStart');
    if (first === 'goals') return templateOptions('goals');
    if (first === 'sensitiveGroups') return templateOptions('sensitiveGroups');
    if (first === 'householdProfileUpdate') {
      return templateOptions('householdProfileUpdate');
    }
    if (first === 'displayName') return [];
    if (first === 'species' || missing.includes('species')) {
      const species = await this.catalog.listSpecies(false);
      const ordered = new Map<string, string>();
      for (const item of [...speciesHints, ...species]) {
        if (!ordered.has(item.speciesId))
          ordered.set(item.speciesId, item.name);
      }
      return [...ordered.entries()]
        .slice(0, HOUSEHOLD_PROFILE_MAX_CHIPS)
        .map(([value, label]) => ({ value, label }));
    }
    if (missing.includes('householdLocation')) {
      return locationOptions();
    }
    if (missing.includes('target')) {
      const units = await this.loadUnits(householdId);
      return units.slice(0, 5).map((item) => ({
        value: item.id,
        label: `${item.speciesLabel} - ${item.site.name}`,
      }));
    }
    if (missing.includes('template')) {
      const units = (await this.loadUnits(householdId)).filter(
        (item) => item.id !== excludeUnitId,
      );
      return units.slice(0, 5).map((item) => ({
        value: item.id,
        label: `${item.speciesLabel} - ${item.site.name}`,
      }));
    }
    if (missing.includes('eventType')) {
      return askForMissingSlot(['eventType']).options;
    }
    if (missing.includes('product')) {
      const products = await this.products.listApprovedProducts();
      const latest = new Map<string, (typeof products)[number]>();
      for (const product of products) {
        if (!latest.has(product.productKey)) {
          latest.set(product.productKey, product);
        }
      }
      return [...latest.values()].slice(0, 5).map((product) => ({
        value: product.productKey,
        label: product.name,
      }));
    }
    if (missing.includes('outputType')) {
      return askForMissingSlot(['outputType']).options;
    }
    return [];
  }

  /** Never trust client-sent screen context ids without household ownership. */
  private async sanitizeSessionContext(
    householdId: string,
    context: CaptureSessionContext,
    units: Array<{ id: string; siteId: string }>,
  ): Promise<CaptureSessionContext> {
    const cleaned: CaptureSessionContext = { ...context };
    if (cleaned.unitId && !units.some((unit) => unit.id === cleaned.unitId)) {
      delete cleaned.unitId;
    }
    if (cleaned.siteId) {
      const ownedByUnit = units.some((unit) => unit.siteId === cleaned.siteId);
      const owned =
        ownedByUnit ||
        Boolean(
          await this.prisma.site.findFirst({
            where: {
              id: cleaned.siteId,
              farm: { householdId },
            },
          }),
        );
      if (!owned) delete cleaned.siteId;
    }
    if (cleaned.farmId) {
      const owned = await this.prisma.farm.findFirst({
        where: { id: cleaned.farmId, householdId },
      });
      if (!owned) delete cleaned.farmId;
    }
    return cleaned;
  }

  private latestAssistantOptions(
    turns: CaptureTurn[],
  ): Array<{ value: string; label: string }> {
    const latest = [...turns]
      .reverse()
      .find((turn) => turn.role === 'ASSISTANT');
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

  private async loadUnits(householdId: string) {
    const units = await this.records.listUnits(householdId);
    return units.map((unit) => ({
      id: unit.id,
      speciesLabel: unit.speciesLabel,
      siteId: unit.siteId,
      domain: unit.domain,
      site: {
        id: unit.site.id,
        name: unit.site.name,
        type: unit.site.type,
      },
    }));
  }

  private async persistDrafts(
    sessionId: string,
    drafts: CaptureDraftInput[],
    status: 'DRAFT' | 'AWAITING_CONFIRM',
  ) {
    for (const draft of drafts) {
      draft.status = status;
    }
    return this.repo.replaceDrafts(
      sessionId,
      drafts.map((draft) => ({
        operation: draft.operation,
        entityType: draft.entityType,
        ...(draft.targetId ? { targetId: draft.targetId } : {}),
        ...(typeof draft.baseVersion === 'number'
          ? { baseVersion: draft.baseVersion }
          : {}),
        payload: draft.payload,
        fieldProvenance: draft.fieldProvenance,
        missingRequired: draft.missingRequired,
        missingRecommended: draft.missingRecommended,
        warnings: draft.warnings,
        status: draft.status,
      })),
    );
  }

  private async recordAuditVersions(
    sessionId: string,
    versions: {
      policyVersion?: string;
      promptVersion?: string;
      kbVersion?: string;
      modelVersion?: string;
    },
  ) {
    await this.repo.updateSession(sessionId, {
      providerVersions: {
        policyVersion: versions.policyVersion ?? 'capture.policy.v1',
        promptVersion: versions.promptVersion ?? 'capture-intent.v1',
        kbVersion: versions.kbVersion ?? 'none',
        ...(versions.modelVersion
          ? { modelVersion: versions.modelVersion }
          : {}),
      },
    });
  }

  private async appendAssistant(
    sessionId: string,
    turnIndex: number,
    question: string,
    options: Array<{ value: string; label: string }>,
    householdName?: string | null,
    meta?: Record<string, unknown>,
  ) {
    const turns = await this.repo.listTurns(sessionId);
    await this.repo.addTurn({
      sessionId,
      turnIndex: Math.max(turnIndex, turns.length),
      role: 'ASSISTANT',
      modality: 'SYSTEM',
      assistantQuestion: question,
      extractedSlots: { options, ...(meta ?? {}) },
      redactNames: [householdName],
    });
  }

  private async assertHouseholdLocations(
    drafts: CaptureDraftInput[],
  ): Promise<void> {
    await assertValidHouseholdLocations(drafts, (provinceCode, communeCode) =>
      this.catalog.isLocationPairValid(provinceCode, communeCode),
    );
  }

  private async draftVersionConflict(sessionId: string) {
    const latestSession = await this.repo.findSessionById(sessionId);
    if (!latestSession) {
      return conflict(
        'DRAFT_VERSION_CONFLICT',
        'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
      );
    }
    const [turns, drafts] = await Promise.all([
      this.repo.listTurns(sessionId),
      this.repo.listDrafts(sessionId),
    ]);
    return conflict(
      'DRAFT_VERSION_CONFLICT',
      'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
      {
        currentDraftVersion: latestSession.draftVersion,
        latestSession: this.present(latestSession, turns, drafts),
      },
    );
  }

  private async requireSession(
    actor: { householdId: string },
    sessionId: string,
  ) {
    const session = await this.repo.findSessionById(sessionId);
    if (!session || session.householdId !== actor.householdId) {
      throw notFound(
        'CAPTURE_SESSION_NOT_FOUND',
        'Không tìm thấy phiên nhập liệu.',
      );
    }
    return session;
  }

  private async expireIfNeeded(
    session: CaptureSession,
  ): Promise<CaptureSession> {
    if (
      session.expiresAt < new Date() &&
      !['DONE', 'DISCARDED', 'COMMITTING'].includes(session.state)
    ) {
      return this.repo.updateSession(session.id, {
        state: 'DISCARDED',
        discardReason: 'EXPIRED',
      });
    }
    return session;
  }

  private present(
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
      options: Array.isArray(assistantMeta.options)
        ? assistantMeta.options
        : [],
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

  private presentCommit(commit: CaptureCommit) {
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
}
