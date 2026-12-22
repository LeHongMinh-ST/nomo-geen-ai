import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CaptureSession,
  CaptureTurn,
  OutputType,
  Prisma,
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
} from '../../../shared/household/household-profile.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { isEditIntent } from '../../../shared/text/edit-command.js';
import { addDaysToDateString } from '../../../shared/time/vietnam-time.js';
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
} from '../domain/capture.types.js';
import {
  interpretHouseholdReply,
  refreshMissingRequired,
  summarizeHouseholdDrafts,
  validateCaptureDrafts,
} from '../domain/capture-flow.js';
import { assertTransition } from '../domain/capture-state-machine.js';
import { isAllowedIntent } from '../domain/draft-validator.js';
import {
  type ExistingHouseholdProfile,
  type HouseholdProfileFieldFocus,
  sameHouseholdValue,
} from '../domain/household-planner.js';
import { recordCareTaskApplication } from './capture-application-recorder.js';
import { CaptureDraftBuilder } from './capture-draft-builder.js';
import { renameAutoNamedSite } from './capture-draft-pure.js';
import {
  correctEditField,
  isEditDraft,
  openTaskOptions,
} from './capture-edit-draft.js';
import {
  householdProvinceHint,
  householdSnapshot,
  latestAssistantOptions,
  missingSlotLabels,
  presentCaptureCommit,
  presentCaptureSession,
} from './capture-presenters.js';
import { askForMissingSlot } from './capture-prompts.js';
import {
  asRecord,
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
  speciesCatalogStatus,
} from './capture-support.js';

const WHICH_SPECIES = 'Bạn muốn trồng/nuôi loại nào';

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
    const summary = summarizeHouseholdDrafts({
      drafts: nextDrafts,
      turns: turns.map((turn) => ({
        role: turn.role,
        extractedSlots: turn.extractedSlots,
      })),
      existingHousehold,
      includeOptional: qAsked > 0,
    });
    const householdIntent = summary.intent;
    const qLimit = summary.questionLimit;

    if (householdIntent && qLimit !== null) {
      const candidate = input.pendingField ?? summary.nextSlot;
      if (candidate && qAsked < qLimit) {
        const options = await this.optionsForMissing(
          actor.householdId,
          [candidate, ...missing],
          carePlanUnitId(nextDrafts),
          speciesHints,
          householdProvinceHint(nextDrafts, existingHousehold),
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
        return presentCaptureSession(
          updated,
          await this.repo.listTurns(sessionId),
          saved,
          prompt.question,
        );
      }
      if (missing.length > 0) {
        const deferredSlots = new Set(summary.deferredSlots);
        const deferredMissing = missing.every((slot) =>
          deferredSlots.has(slot),
        );
        const remaining = missing.filter((slot) => !deferredSlots.has(slot));
        const labels = missingSlotLabels(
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
              householdProvinceHint(nextDrafts, existingHousehold),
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
        return presentCaptureSession(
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
      return presentCaptureSession(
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
            householdProvinceHint(nextDrafts, existingHousehold),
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
      return presentCaptureSession(
        updated,
        await this.repo.listTurns(sessionId),
        saved,
        prompt,
      );
    }
    const missingPrompt = askForMissingSlot(missing, options);
    const assistantQuestion =
      missing[0] === 'species' && speciesHints[0] && modality !== 'CHIP'
        ? speciesHints.length > 1
          ? `${WHICH_SPECIES}: ${speciesHints
              .map((hint) => hint.name)
              .join(', ')
              .replace(/, ([^,]+)$/, ' hay $1')}?`
          : `Bạn vừa nói "${text.trim().replace(/\s+/g, ' ').slice(0, 80)}" — có phải bạn muốn trồng ${speciesHints[0].name} không?`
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
    return presentCaptureSession(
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
    return presentCaptureSession(session, [], []);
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
    const existingHousehold = await householdSnapshot(
      this.households,
      actor.householdId,
    );
    await validateCaptureDrafts(input.drafts, {
      draftValidation: {
        allowMissingRequired: true,
        existingHousehold,
      },
      locationPairExists: (provinceCode, communeCode) =>
        this.catalog.isLocationPairValid(provinceCode, communeCode),
    });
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
    const missing = refreshMissingRequired(input.drafts, existingHousehold);
    const summary = summarizeHouseholdDrafts({
      drafts: input.drafts,
      existingHousehold,
    });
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
      const slot = summary.nextSlot ?? missing[0] ?? '';
      const prompt = askForMissingSlot(
        [slot],
        await this.optionsForMissing(
          actor.householdId,
          [slot, ...missing],
          carePlanUnitId(input.drafts),
          [],
          householdProvinceHint(input.drafts, existingHousehold),
        ),
      );
      await this.appendAssistant(
        session.id,
        0,
        prompt.question,
        prompt.options,
        existingHousehold.displayName,
        summary.intent ? { slot } : undefined,
      );
      return presentCaptureSession(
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
    return presentCaptureSession(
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
    return presentCaptureSession(current, turns, drafts);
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
    const previousOptions = latestAssistantOptions(turns);
    const askedWhichSpecies = Boolean(
      turns
        .filter((turn) => turn.role === 'ASSISTANT')
        .at(-1)
        ?.assistantQuestion?.startsWith(WHICH_SPECIES),
    );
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

    const existingHousehold = await householdSnapshot(
      this.households,
      actor.householdId,
    );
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
    let nextDrafts: CaptureDraftInput[] = draftsToInputs(currentDrafts);
    let warnings: string[] = [];
    let changed = false;
    let blockedOnly = false;
    let assistantQuestion = '';
    let options: Array<{ value: string; label: string }> = [];
    let skipHandled = false;
    let pendingField: HouseholdProfileFieldFocus | undefined;
    const turnSummary = summarizeHouseholdDrafts({
      drafts: nextDrafts,
      turns: turns.map((turn) => ({
        role: turn.role,
        extractedSlots: turn.extractedSlots,
      })),
      existingHousehold,
    });
    const askedSlot = turnSummary.askedSlot;
    const qAsked = turnSummary.questionTurns;
    const preMissing = turnSummary.missing;
    const expectingUpdateField =
      askedSlot === 'householdProfileUpdate' ||
      (!askedSlot && preMissing.includes('householdProfileUpdate'));

    if (input.chip) {
      const chipSlotKey = String(input.chip.slot ?? '')
        .trim()
        .toLowerCase();
      const reply = interpretHouseholdReply({
        choice: input.chip,
        expectingUpdateField:
          expectingUpdateField || chipSlotKey === 'householdprofileupdate',
        previousOptions,
      });
      if (reply.kind === 'SELECT_FIELD' && reply.selectedField) {
        pendingField = reply.selectedField;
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
          refreshMissingRequired(nextDrafts, existingHousehold);
        }
      }
    } else {
      const reply = interpretHouseholdReply({
        text,
        drafts: nextDrafts,
        existingHousehold,
        askedSlot,
        previousOptions,
        expectingUpdateField,
      });
      if (reply.kind === 'CANCEL') return this.cancel(actor, sessionId);
      if (reply.kind === 'DEFER') {
        changed = changed || reply.changed;
        skipHandled = true;
      } else if (reply.kind === 'SELECT_FIELD' && reply.selectedField) {
        pendingField = reply.selectedField;
        changed = true;
        skipHandled = true;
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
        // An edit command names its own target; it is not an answer to another draft.
        const startsEdit =
          !hasHouseholdDraft &&
          safe.some(
            (item) =>
              isEditIntent(item.intent) && !existingIntents.has(item.intent),
          );
        const appliedClarification =
          nextDrafts.length > 0 && !startsEdit
            ? await this.drafts.applyClarificationReply(
                nextDrafts,
                text,
                source,
                units,
                extraction.items,
                actor.householdId,
                // "Đúng rồi" không chọn được loài khi vừa hỏi giữa nhiều loài.
                askedWhichSpecies ? [] : previousOptions,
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
      refreshMissingRequired(nextDrafts, existingHousehold);
    }
    await validateCaptureDrafts(nextDrafts, {
      locationPairExists: (provinceCode, communeCode) =>
        this.catalog.isLocationPairValid(provinceCode, communeCode),
    });
    const missing = summarizeHouseholdDrafts({
      drafts: nextDrafts,
      existingHousehold,
    }).missing;
    const speciesHints =
      nextDrafts.length > 0 &&
      missing.includes('species') &&
      modality !== 'CHIP' &&
      text.trim()
        ? await this.catalog.suggestSpecies(text, HOUSEHOLD_PROFILE_MAX_CHIPS)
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
    return presentCaptureSession(session, currentTurns, currentDrafts);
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
    const existingHousehold = await householdSnapshot(
      this.households,
      actor.householdId,
    );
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
      refreshMissingRequired(inputs, existingHousehold);
      // Continue through the shared persist/recompute block below.
    } else if (isEditDraft(targetInput)) {
      correctEditField(
        targetInput,
        input.path,
        input.value,
        source,
        this.carePlanning.todayDate(),
      );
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
      if (input.path === 'siteType') renameAutoNamedSite(inputs, targetInput);
    }
    if (input.path === 'unitId') {
      delete targetInput.payload.siteId;
    }
    if (input.path === 'siteId') {
      delete targetInput.payload.unitId;
    }
    await validateCaptureDrafts(inputs, {
      locationPairExists: (provinceCode, communeCode) =>
        this.catalog.isLocationPairValid(provinceCode, communeCode),
    });
    const missing = refreshMissingRequired(inputs, existingHousehold);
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
      const summary = summarizeHouseholdDrafts({
        drafts: inputs,
        existingHousehold,
      });
      const slot = summary.nextSlot ?? missing[0] ?? '';
      const prompt = askForMissingSlot(
        [slot],
        await this.optionsForMissing(
          actor.householdId,
          [slot, ...missing],
          carePlanUnitId(inputs),
          [],
          householdProvinceHint(inputs, existingHousehold),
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
        summary.intent ? { slot } : undefined,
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
    return presentCaptureSession(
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
      return presentCaptureCommit(existing);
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
    await validateCaptureDrafts(drafts, {
      draftValidation: { existingHousehold },
      locationPairExists: (provinceCode, communeCode) =>
        this.catalog.isLocationPairValid(provinceCode, communeCode),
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
          if (careDraft.payload.intent === 'reschedule_care_task') {
            createdRefs.push(
              await this.carePlanning.commitRescheduleDraft(tx, {
                householdId: actor.householdId,
                draft: careDraft,
              }),
            );
            continue;
          }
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
      return presentCaptureCommit(commit);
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
          return presentCaptureCommit(raced);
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
    return recordCareTaskApplication(
      {
        prisma: this.prisma,
        outbox: this.outbox,
        carePlanning: this.carePlanning,
        safety: this.safety,
      },
      actor,
      taskId,
      input,
    );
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
    if (first === 'careTask') {
      return openTaskOptions(
        await this.carePlanning.listOpenTasks(householdId),
      );
    }
    if (first === 'dueDate') {
      const today = this.carePlanning.todayDate();
      return [
        ['Ngày mai', 1],
        ['Ngày kia', 2],
        ['Tuần sau', 7],
      ].map(([label, days]) => ({
        value: addDaysToDateString(today, Number(days)),
        label: String(label),
      }));
    }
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

  private async loadUnits(householdId: string) {
    const units = await this.records.listUnits(householdId);
    return units.map((unit) => ({
      id: unit.id,
      speciesLabel: unit.speciesLabel,
      siteId: unit.siteId,
      domain: unit.domain,
      status: unit.status,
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
        latestSession: presentCaptureSession(latestSession, turns, drafts),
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
}
