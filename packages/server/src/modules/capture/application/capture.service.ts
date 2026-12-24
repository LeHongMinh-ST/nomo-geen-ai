import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CaptureSession,
  CaptureTurn,
  EntityDraft,
  OutputType,
} from '@prisma/client';
import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import {
  HOUSEHOLD_PROFILE_ERRORS,
  HOUSEHOLD_PROFILE_MAX_CHIPS,
  HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
} from '../../../shared/household/household-profile.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { isEditIntent } from '../../../shared/text/edit-command.js';
import { assertPlannedStartDate } from '../../../shared/time/planned-start-date.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
  isValidDateString,
} from '../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { normalizeHouseholdProfilePatch } from '../../access-household/domain/household.js';

import type {
  IntentExtractionPort,
  IntentExtractionResult,
} from '../../ai-gateway/domain/ai.ports.js';
import { INTENT_EXTRACTION_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import {
  ReferenceCatalogService,
  type SpeciesCandidate,
} from '../../knowledge/application/reference-catalog.service.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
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
  gardenChecklist,
  nextGardenField,
  RECOMMENDED_GARDEN_FIELDS,
} from '../domain/garden-checklist.js';
import {
  askedSlotFromTurns,
  type ExistingHouseholdProfile,
  type HouseholdProfileFieldFocus,
  isInfoRefusalText,
  isReviewReplyText,
  isSoftDeferReplyText,
  markSlotDeferred,
  sameHouseholdValue,
} from '../domain/household-planner.js';
import { guardPlannedCrops } from '../domain/planned-crop-guard.js';
import {
  deferPlantingScale,
  PLANTING_SCALE_SLOT,
  plantingScaleQuestion,
  plantingScaleReply,
} from '../domain/planting-scale.js';
import { recordCareTaskApplication } from './capture-application-recorder.js';
import { careTaskLinkOptions } from './capture-care-task-link.js';
import { confirmCapture } from './capture-confirm.js';
import { recordHarvest } from './capture-harvest-recorder.js';
import {
  householdProvinceHint,
  householdSnapshot,
  latestAssistantOptions,
  missingSlotLabels,
  presentCaptureSession,
} from './capture-presenters.js';
import { CaptureDraftBuilder } from './drafting/capture-draft-builder.js';
import { renameAutoNamedSite } from './drafting/capture-draft-pure.js';
import {
  correctEditField,
  isEditDraft,
  openTaskOptions,
} from './drafting/capture-edit-draft.js';
import {
  deferPlannedStart,
  releasePlannedStart,
} from './drafting/capture-garden-link.js';
import {
  askedAbout,
  askForMissingSlot,
  gardenFieldQuestion,
  plannedStartQuestion,
} from './drafting/capture-prompts.js';
import {
  asRecord,
  canonicalGoalValues,
  canonicalSensitiveGroupValues,
  carePlanUnitId,
  compactContext,
  describeDrafts,
  draftsToInputs,
  invalidateCropDependents,
  isCorrection,
  removeDraftField,
  SITE_TYPE_LABEL,
  setNestedValue,
  setProfileDraftField,
  siteDraftForUnit,
  speciesCatalogStatus,
} from './drafting/capture-support.js';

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
      safety,
    );
  }

  private async checklistFarmContext(
    householdId: string,
  ): Promise<Record<string, unknown>> {
    const [farm, units] = await Promise.all([
      this.records.findProfileFarm(householdId),
      this.records.listUnits(householdId),
    ]);
    return {
      ...(farm ?? {}),
      crops: units
        .filter((unit) => unit.status === 'ACTIVE')
        .map((unit) => unit.speciesLabel),
    };
  }

  private applyGardenRecommendations(
    drafts: CaptureDraftInput[],
    existingFarm?: Record<string, unknown>,
  ): void {
    const checklist = gardenChecklist(drafts, existingFarm);
    for (const draft of drafts) {
      if (draft.entityType !== 'FARM_PROFILE') continue;
      draft.missingRecommended = checklist
        ? checklist
            .filter((item) => !item.required && item.state === 'MISSING')
            .map((item) => item.field)
        : [];
    }
  }

  private async presentSession(
    householdId: string,
    session: CaptureSession,
    turns: CaptureTurn[],
    drafts: EntityDraft[],
    question?: string,
    existingFarm?: Record<string, unknown>,
  ) {
    const farmContext =
      existingFarm ?? (await this.checklistFarmContext(householdId));
    return presentCaptureSession(session, turns, drafts, question, {
      existingFarm: farmContext,
    });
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
      existingFarm?: Record<string, unknown>;
      reviewRequested?: boolean;
      infoRefusal?: string;
    },
  ) {
    const { modality, changed, existingHousehold, speciesHints, qAsked } =
      input;
    const missing = [...input.missing];
    const sessionId = session.id;
    const existingFarm = input.existingFarm;
    this.applyGardenRecommendations(nextDrafts, existingFarm);
    if (input.infoRefusal) {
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
      const question =
        'Mình hiểu bạn chưa muốn cung cấp thông tin này. Mình sẽ để sau, bạn có thể bổ sung khi nào thấy thoải mái.';
      await this.appendAssistant(
        sessionId,
        turns.length + 1,
        question,
        [],
        existingHousehold.displayName,
        { slot: input.infoRefusal },
      );
      return this.presentSession(
        actor.householdId,
        updated,
        await this.repo.listTurns(sessionId),
        saved,
        question,
        existingFarm,
      );
    }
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
          nextDrafts,
        );
        const prompt = askForMissingSlot(
          [candidate],
          options,
          await this.askedAbout(actor.householdId, nextDrafts, candidate),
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
          prompt.question,
          prompt.options,
          existingHousehold.displayName,
          { slot: candidate },
        );
        return this.presentSession(
          actor.householdId,
          updated,
          await this.repo.listTurns(sessionId),
          saved,
          prompt.question,
          existingFarm,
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
              nextDrafts,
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
        return this.presentSession(
          actor.householdId,
          updated,
          await this.repo.listTurns(sessionId),
          saved,
          assistantQuestion,
          existingFarm,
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
      return this.presentSession(
        actor.householdId,
        updated,
        await this.repo.listTurns(sessionId),
        saved,
        prompt,
        existingFarm,
      );
    }

    const checklist = gardenChecklist(nextDrafts, existingFarm);
    if (checklist && !missing.includes('farmName')) {
      const requiredBlocking = checklist.filter(
        (item) =>
          item.required &&
          item.state !== 'COMPLETED' &&
          !(item.field === 'plannedStart' && item.state === 'DEFERRED'),
      );
      const optionalAsked = turns.filter((turn) => {
        if (turn.role !== 'ASSISTANT') return false;
        const meta = asRecord(turn.extractedSlots);
        return (
          typeof meta.slot === 'string' &&
          (RECOMMENDED_GARDEN_FIELDS as readonly string[]).includes(meta.slot)
        );
      }).length;
      const nextField = nextGardenField(checklist);
      const nextItem = checklist.find((item) => item.field === nextField);
      const canAskNext = Boolean(
        nextField && (nextItem?.required || optionalAsked < 4),
      );
      const canConfirm = requiredBlocking.length === 0;
      const askNext =
        canAskNext &&
        (!canConfirm || nextItem?.required || !input.reviewRequested);
      if (!askNext && canConfirm) {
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
        return this.presentSession(
          actor.householdId,
          updated,
          await this.repo.listTurns(sessionId),
          saved,
          prompt,
          existingFarm,
        );
      }
      let assistantQuestion: string;
      let options: Array<{ value: string; label: string }>;
      let slot: string | undefined;
      if (askNext && nextField) {
        const prompt = gardenFieldQuestion(nextField);
        assistantQuestion = prompt.question;
        options = prompt.options;
        slot = nextField;
      } else {
        const labels = missingSlotLabels(
          requiredBlocking.map((item) => item.field),
        );
        assistantQuestion = `Mình còn thiếu: ${labels}. Bạn bổ sung giúp mình nhé?`;
        options = [];
        slot = requiredBlocking[0]?.field;
      }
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
        slot ? { slot } : undefined,
      );
      return this.presentSession(
        actor.householdId,
        updated,
        await this.repo.listTurns(sessionId),
        saved,
        assistantQuestion,
        existingFarm,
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
            nextDrafts,
          )
        : [];
    const scalePrompt =
      missing.length === 0
        ? plantingScaleQuestion(
            nextDrafts,
            turns.filter(
              (turn) =>
                turn.role === 'ASSISTANT' &&
                asRecord(turn.extractedSlots).slot === PLANTING_SCALE_SLOT,
            ).length,
          )
        : null;
    if (missing.length === 0 && !scalePrompt) {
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
      return this.presentSession(
        actor.householdId,
        updated,
        await this.repo.listTurns(sessionId),
        saved,
        prompt,
        existingFarm,
      );
    }
    const missingPrompt =
      scalePrompt ??
      askForMissingSlot(
        missing,
        options,
        await this.askedAbout(actor.householdId, nextDrafts, missing[0]),
      );
    const slot = scalePrompt ? PLANTING_SCALE_SLOT : missing[0];
    const assistantQuestion =
      missing[0] === 'plannedStart'
        ? plannedStartQuestion(nextDrafts)
        : missing[0] === 'species' && speciesHints[0] && modality !== 'CHIP'
          ? speciesHints.length > 1
            ? `${WHICH_SPECIES}: ${speciesHints
                .map((hint) => hint.name)
                .join(', ')
                .replace(/, ([^,]+)$/, ' hay $1')}?`
            : `Có phải bạn muốn nói ${speciesHints[0].name} không?`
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
      slot ? { slot } : undefined,
    );
    return this.presentSession(
      actor.householdId,
      updated,
      await this.repo.listTurns(sessionId),
      saved,
      assistantQuestion,
      existingFarm,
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
    return this.presentSession(actor.householdId, session, [], []);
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
    await this.drafts.linkGarden(actor.householdId, input.drafts);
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
          input.drafts,
        ),
        await this.askedAbout(actor.householdId, input.drafts, slot),
      );
      await this.appendAssistant(
        session.id,
        0,
        prompt.question,
        prompt.options,
        existingHousehold.displayName,
        summary.intent ? { slot } : undefined,
      );
      return this.presentSession(
        actor.householdId,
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
    return this.presentSession(
      actor.householdId,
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
    options?: {
      includeDraftEntityTypes?: boolean;
      includeDraftFields?: boolean;
      includePendingSlot?: boolean;
      /** Intent and unit ids for server-side guards; never shown to the model. */
      includeDraftIntentSummary?: boolean;
    },
  ): Promise<{
    sessionId: string;
    draftEntityTypes?: string[];
    draftFields?: string[];
    pendingSlot?: string;
    draftIntents?: string[];
    draftUnitIds?: string[];
  } | null> {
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
    if (
      options?.includeDraftEntityTypes ||
      options?.includeDraftFields ||
      options?.includePendingSlot ||
      options?.includeDraftIntentSummary
    ) {
      const drafts = await this.repo.listDrafts(current.id);
      const fields: string[] = [
        ...new Set(
          drafts.flatMap((draft) => [
            ...Object.keys(asRecord(draft.payload)).filter(
              (key) =>
                ![
                  'intent',
                  'localRef',
                  'rawText',
                  'targetId',
                  'baseVersion',
                ].includes(key),
            ),
            ...(Array.isArray(draft.missingRequired)
              ? draft.missingRequired.map(String)
              : []),
            ...(Array.isArray(draft.missingRecommended)
              ? draft.missingRecommended.map(String)
              : []),
          ]),
        ),
      ];
      let pendingSlot: string | undefined;
      if (options.includePendingSlot) {
        const turns = await this.repo.listTurns(current.id);
        for (let index = turns.length - 1; index >= 0; index -= 1) {
          const turn = turns[index];
          if (turn?.role !== 'ASSISTANT') continue;
          const meta = asRecord(turn.extractedSlots);
          if (typeof meta.slot === 'string' && meta.slot.trim()) {
            pendingSlot = meta.slot;
            break;
          }
          break;
        }
      }
      return {
        sessionId: current.id,
        ...(options.includeDraftEntityTypes
          ? {
              draftEntityTypes: [
                ...new Set(drafts.map((draft) => draft.entityType)),
              ],
            }
          : {}),
        ...(options.includeDraftFields ? { draftFields: fields } : {}),
        ...(pendingSlot ? { pendingSlot } : {}),
        ...(options.includeDraftIntentSummary
          ? {
              draftIntents: [
                ...new Set(
                  drafts
                    .map((draft) => asRecord(draft.payload).intent)
                    .filter(
                      (intent): intent is string =>
                        typeof intent === 'string' && intent.trim().length > 0,
                    ),
                ),
              ],
              draftUnitIds: [
                ...new Set(
                  drafts
                    .map((draft) => asRecord(draft.payload).unitId)
                    .filter(
                      (unitId): unitId is string =>
                        typeof unitId === 'string' && unitId.trim().length > 0,
                    ),
                ),
              ],
            }
          : {}),
      };
    }
    return { sessionId: current.id };
  }

  /** Whether a sentence only gives the size of the planting being declared. */
  async tellsPlantingScale(
    actor: { householdId: string },
    sessionId: string,
    text: string,
  ): Promise<boolean> {
    await this.requireSession(actor, sessionId);
    const [turns, drafts] = await Promise.all([
      this.repo.listTurns(sessionId),
      this.repo.listDrafts(sessionId),
    ]);
    return (
      plantingScaleReply(
        draftsToInputs(drafts),
        text,
        askedSlotFromTurns(turns) === PLANTING_SCALE_SLOT,
      ) !== null
    );
  }

  async getSession(actor: { householdId: string }, sessionId: string) {
    const session = await this.requireSession(actor, sessionId);
    const current = await this.expireIfNeeded(session);
    const [turns, drafts] = await Promise.all([
      this.repo.listTurns(sessionId),
      this.repo.listDrafts(sessionId),
    ]);
    return this.presentSession(actor.householdId, current, turns, drafts);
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
    const existingFarm = await this.checklistFarmContext(actor.householdId);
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
    let reviewRequested = false;
    let pendingField: HouseholdProfileFieldFocus | undefined;
    let infoRefusal: string | undefined;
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
    const gardenFields = [
      'location',
      'plannedStart',
      'areaM2',
      'crops',
      'soilType',
      'baselineInputNote',
      'purpose',
    ];
    const askedGardenField =
      typeof askedSlot === 'string' && gardenFields.includes(askedSlot);
    const garden = gardenChecklist(nextDrafts, existingFarm);

    const deferSlot = (slot: string | undefined, rawText: string): void => {
      const target = slot ?? preMissing[0];
      if (!target) return;
      if (
        (target === 'plannedStart' ||
          target === 'expectedStartAt' ||
          target === 'startDate') &&
        deferPlannedStart(nextDrafts, rawText)
      ) {
        changed = true;
      }
      if (
        (target === PLANTING_SCALE_SLOT &&
          deferPlantingScale(nextDrafts, rawText)) ||
        markSlotDeferred(nextDrafts, target, rawText)
      ) {
        changed = true;
      }
      refreshMissingRequired(nextDrafts, existingHousehold);
    };

    if (input.chip) {
      const chipSlotKey = String(input.chip.slot ?? '')
        .trim()
        .toLowerCase();
      const chipText = String(
        input.chip.label ?? input.chip.value ?? '',
      ).trim();
      const chipValue = String(input.chip.value ?? '')
        .trim()
        .toLowerCase();
      if (garden && (chipValue === 'review' || isReviewReplyText(chipText))) {
        reviewRequested = true;
      } else if (
        chipValue === 'defer' ||
        (askedSlot && isSoftDeferReplyText(chipText))
      ) {
        deferSlot(askedSlot, chipText);
      } else if (askedGardenField) {
        const applied = await this.drafts.applyClarificationReply(
          nextDrafts,
          chipText,
          'user_chip',
          units,
          [],
          actor.householdId,
          previousOptions,
          existingHousehold,
          askedSlot,
        );
        if (applied) {
          changed = true;
          refreshMissingRequired(nextDrafts, existingHousehold);
        }
      } else {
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
      }
    } else {
      if (
        garden &&
        (isReviewReplyText(text) ||
          (session.state === 'CONFIRMING' && isCorrection(text)))
      ) {
        reviewRequested = true;
        if (isReviewReplyText(text)) skipHandled = true;
      }
      if (!skipHandled && askedSlot && isInfoRefusalText(text)) {
        deferSlot(askedSlot, text);
        infoRefusal = askedSlot;
        skipHandled = true;
      }
      if (
        !skipHandled &&
        askedSlot &&
        (isSoftDeferReplyText(text) ||
          (askedSlot === PLANTING_SCALE_SLOT && isReviewReplyText(text)))
      ) {
        deferSlot(askedSlot, text);
        skipHandled = true;
      }
      const reply = skipHandled
        ? ({ kind: 'NONE', changed: false } as const)
        : interpretHouseholdReply({
            text,
            drafts: nextDrafts,
            existingHousehold,
            askedSlot,
            previousOptions,
            expectingUpdateField,
          });
      if (reply.kind === 'CANCEL') return this.cancel(actor, sessionId);
      if (reply.kind === 'DEFER') {
        changed =
          (preMissing[0] === 'plannedStart' &&
            deferPlannedStart(nextDrafts, text)) ||
          changed ||
          reply.changed;
        skipHandled = true;
      } else if (reply.kind === 'SELECT_FIELD' && reply.selectedField) {
        pendingField = reply.selectedField;
        changed = true;
        skipHandled = true;
      }
      if (!skipHandled) {
        let extraction: IntentExtractionResult;
        try {
          extraction = guardPlannedCrops(
            text,
            turnOptions?.preExtracted ??
              (await this.ai.extract(text, {
                householdId: actor.householdId,
                ...(session.conversationId
                  ? { conversationId: session.conversationId }
                  : {}),
                policyVersion: 'capture.policy.v1',
                kbVersion: 'none',
              })),
          );
        } catch (error) {
          // An open draft survives a bad model turn; local rules still fill
          // short soil/input answers and otherwise the question is asked again.
          if (nextDrafts.length === 0) throw error;
          extraction = {
            mode: 'UNCERTAIN',
            confidence: 0,
            items: [],
            modelVersion: 'local-fallback',
            promptVersion: 'capture-fallback.v1',
          };
        }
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
        // "Không phải, 30 m²" at the card fixes the draft being shown, and
        // "20 m², khoảng 30 con" completes the herd being declared.
        const startsEdit =
          !hasHouseholdDraft &&
          !(session.state === 'CONFIRMING' && isCorrection(text)) &&
          !plantingScaleReply(
            nextDrafts,
            text,
            askedSlot === PLANTING_SCALE_SLOT,
          ) &&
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
          // Keep whatever draft is already open; new work is added to it
          // instead of dropping an unsaved earlier draft.
          const builtDrafts: CaptureDraftInput[] = [];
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
            builtDrafts.push(...built);
          }
          for (const draft of builtDrafts) {
            draft.warnings.push(...warnings);
          }
          const keepOpenDraft = nextDrafts.some((draft) =>
            ['EVENT_LOG', 'FARM_PROFILE', 'PRODUCTION_UNIT', 'SITE'].includes(
              draft.entityType,
            ),
          );
          if (
            startsEdit ||
            !keepOpenDraft ||
            (nextDrafts.some(isEditDraft) &&
              nextDrafts.every(
                (draft) => refreshMissingRequired([draft]).length === 0,
              ) &&
              safe.every((item) => isEditIntent(item.intent)))
          ) {
            nextDrafts = builtDrafts;
          } else {
            nextDrafts.push(...builtDrafts);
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
            'Mình chưa nghe rõ ý bạn. Bạn muốn trồng cây hay ghi việc chăm sóc?';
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
        'Mình chưa ghi được việc này. Bạn có thể kể việc chăm sóc, lần bón phân, dùng thuốc hoặc lần thu hoạch để mình ghi.';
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
      await this.drafts.linkGarden(actor.householdId, nextDrafts);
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
        ? await this.suggestSpecies(nextDrafts, text)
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
        existingFarm,
        reviewRequested,
        ...(infoRefusal ? { infoRefusal } : {}),
      });
    }

    const currentTurns = await this.repo.listTurns(sessionId);
    return this.presentSession(
      actor.householdId,
      session,
      currentTurns,
      currentDrafts,
    );
  }

  /** A reply about something else keeps suggesting from the first sentence. */
  private async suggestSpecies(drafts: CaptureDraftInput[], text: string) {
    const note = drafts
      .map((draft) => asRecord(draft.payload.body).note)
      .find((value) => typeof value === 'string');
    const named = await this.catalog.resolveSpeciesText(text);
    const said = named.length === 0 && typeof note === 'string' ? note : text;
    return this.catalog.suggestSpecies(said, HOUSEHOLD_PROFILE_MAX_CHIPS);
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
      input.path === 'startDate' &&
      targetInput.entityType === 'CARE_PLAN'
    ) {
      const day = String(input.value ?? '').slice(0, 10);
      if (!isValidDateString(day)) {
        throw badRequest('INVALID_START_DATE', 'Ngày bắt đầu không hợp lệ.');
      }
      assertPlannedStartDate(dateStringToUtcDate(day));
      const { payload, fieldProvenance, missingRequired, warnings } =
        await this.carePlanning.buildCaptureDraft({
          householdId: actor.householdId,
          requestedUnitId: String(targetInput.payload.unitId ?? ''),
          startDate: day,
          source,
        });
      // Every task moves with the first day, so the card shows the new dates.
      Object.assign(targetInput, {
        payload,
        fieldProvenance,
        missingRequired,
        warnings,
      });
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
      if (input.path === 'expectedStartAt') {
        const day = String(input.value ?? '').slice(0, 10);
        if (!isValidDateString(day)) {
          throw badRequest('INVALID_START_DATE', 'Ngày bắt đầu không hợp lệ.');
        }
        assertPlannedStartDate(dateStringToUtcDate(day));
        releasePlannedStart(inputs, targetInput.payload.expectedStartAt);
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
        // The old quote ("2 sào") no longer explains the new number.
        rawValue: input.value,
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
    await this.drafts.linkGarden(actor.householdId, inputs);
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
          inputs,
        ),
        await this.askedAbout(actor.householdId, inputs, slot),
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
    return this.presentSession(
      actor.householdId,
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
    const commit = await confirmCapture(
      {
        repo: this.repo,
        prisma: this.prisma,
        outbox: this.outbox,
        households: this.households,
        catalog: this.catalog,
        safety: this.safety,
        records: this.records,
        carePlanning: this.carePlanning,
      },
      actor,
      sessionId,
      input,
    );
    return {
      ...commit,
      planSuggestions: await this.planSuggestions(
        actor.householdId,
        commit.createdRefs,
      ),
    };
  }

  /** New crops and animals that have an approved schedule waiting for them. */
  private async planSuggestions(householdId: string, refs: unknown[]) {
    const unitIds = refs
      .map(asRecord)
      .filter((ref) => ref.entityType === 'PRODUCTION_UNIT')
      .map((ref) => String(ref.id));
    if (unitIds.length === 0) return [];
    // The record is saved by now; a failed hint must not look like a failed save.
    try {
      const units = await this.carePlanning.describeGrowth(
        householdId,
        unitIds,
      );
      return units
        .filter((unit) => unit.canPlan)
        .map(({ unitId, speciesLabel, siteName }) => ({
          unitId,
          speciesLabel,
          siteName,
        }));
    } catch {
      return [];
    }
  }

  recordHarvest(
    actor: { householdId: string; accountId: string },
    input: Parameters<typeof recordHarvest>[2],
  ) {
    return recordHarvest(
      {
        prisma: this.prisma,
        outbox: this.outbox,
        carePlanning: this.carePlanning,
        safety: this.safety,
      },
      actor,
      input,
    );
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
    drafts: CaptureDraftInput[] = [],
  ): Promise<Array<{ value: string; label: string }>> {
    const first = missing[0];
    if (first === 'careTaskLink') {
      return careTaskLinkOptions(drafts, this.carePlanning.todayDate());
    }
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

  private askedAbout(
    householdId: string,
    drafts: CaptureDraftInput[],
    slot = '',
  ) {
    return askedAbout(drafts, slot, () => this.loadUnits(householdId));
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
