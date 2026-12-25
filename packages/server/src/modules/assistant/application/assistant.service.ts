import { Inject, Injectable, Optional } from '@nestjs/common';
import type { AnswerKind, MessageModality } from '@prisma/client';
import type {
  IntentExtractionPort,
  IntentExtractionResult,
  ToolPlannerPort,
} from '../../../platform/ai-gateway/domain/ai.ports.js';
import {
  INTENT_EXTRACTION_PORT,
  TOOL_PLANNER_PORT,
} from '../../../platform/ai-gateway/domain/ai.tokens.js';
import type { IntentMode } from '../../../platform/ai-gateway/domain/intent.js';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { hasUnsavedInputApplication } from '../../../shared/context/unsaved-input-application.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  DomainError,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES } from '../../../shared/household/household-profile.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
  UNSAVED_SPRAY_ANSWER,
} from '../../../shared/safety/safety-text.js';
import {
  ASSISTANT_SCOPE_POLICY_VERSION,
  asksHumanMedicine,
  OUT_OF_SCOPE_ANSWER,
} from '../../../shared/scope/assistant-scope.js';
import {
  asksHowTo,
  hasQuestionCue,
  normalizeText,
  sha256Hex,
} from '../../../shared/text/text.util.js';
import { toVietnamDateString } from '../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import {
  type AdvisoryAnswer,
  AdvisoryService,
} from '../../advisory/application/advisory.service.js';
import {
  ADVISORY_REPOSITORY,
  type AdvisoryRepository,
} from '../../advisory/domain/advisory.repository.js';
import {
  SAFETY_CONCLUSION_REFUSAL_ANSWER,
  SAFETY_REFUSAL_ANSWER,
} from '../../advisory/domain/advisory-policy.js';
import { QuotaService } from '../../billing/application/quota.service.js';
import {
  createTurnCharge,
  type TurnCharge,
} from '../../billing/domain/quota.types.js';
import { CaptureService } from '../../capture/application/capture.service.js';
import type {
  PlannedSession,
  PlannedTurn,
} from '../../capture/application/drafting/capture-planned-turn.js';
import { isCorrection } from '../../capture/application/drafting/capture-support.js';
import { isAllowedIntent } from '../../capture/domain/draft-validator.js';
import {
  isReviewReplyText,
  isSoftDeferReplyText,
} from '../../capture/domain/household-planner.js';
import { guardPlannedCrops } from '../../capture/domain/planned-crop-guard.js';
import {
  SAFETY_DECISION_PORT,
  type SafetyDecisionPort,
} from '../../safety-decision/domain/safety-decision.port.js';
import { WeatherService } from '../../weather/application/weather.service.js';
import {
  ASSISTANT_POLICY_VERSION,
  type AssistantAnswerKind,
  type AssistantResponse,
  type AssistantScreenContext,
  type SendAssistantMessageInput,
} from '../domain/assistant.types.js';
import {
  CARE_PLANNING_PORT,
  type CarePlanningPort,
} from '../domain/care-planning.port.js';
import {
  dependsOnSession,
  type FollowUpState,
  type ResolvedFollowUp,
  resolveFollowUp,
  resolvePendingReply,
  type SessionContext,
  sessionTurns,
} from '../domain/follow-up.js';
import {
  draftCommand,
  type SmallTalk,
  smallTalk,
} from '../domain/spoken-command.js';
import { AssistantConversationHistory } from './assistant-conversation-history.js';
import {
  AssistantPlanRunner,
  type CaptureFlowResult,
  OUT_OF_TURNS,
} from './assistant-plan-runner.js';
import {
  type AdvisoryRequest,
  AI_DAILY_LIMIT_ANSWER,
  answerHouseholdDataQuestion,
  askExtraction,
  askWhichUnit,
  asRecord,
  type CoreAnswer,
  clarifyPicker,
  followUpClarify,
  gardenCheckClarify,
  isUniqueViolation,
  isUseNowSkipReply,
  mentionsSpecies,
  mixedChoicePicker,
  modeForIntent,
  namesUnit,
  policyAnswer,
  type RoutedAnswer,
  type RouteInput,
  resolveExtractionMode,
  resolveModality,
  selectPrimaryIntent,
  stripUseNowTrigger,
  withTasksSummary,
} from './assistant-reply-support.js';
import { ContextBuilder } from './context-builder.service.js';
import {
  askWhatToFix,
  draftOnScreen,
  lastReply,
  nothingFixed,
  runDraftCommand,
  systemAnswer,
} from './draft-command.js';
import {
  askDraftAgain,
  isQuickDraftReply,
  openDraftReminder,
  pressToFix,
  withAwaitedSentence,
  withNote,
} from './draft-turn.js';
import {
  asksForPrescription,
  asksHowToPlant,
  type GardenCheckState,
  gardenCheckKind,
  lastGardenCheck,
  productNamedIn,
  resumeGardenCheck,
  unitAskedAbout,
  unitLabel,
} from './garden-check.js';
import { answerScheduleQuestion } from './schedule-question.js';
import { SessionContextService } from './session-context.service.js';

type AnswerKindEnum = AnswerKind;

const CAPTURE_MODE_AUTO_CONFIDENCE = 0.85;
const CAPTURE_MODE_ASK_CONFIDENCE = 0.6;
const TOPIC_QUESTION =
  'Bạn đang hỏi về bệnh hay vấn đề gì ở cây trồng hay vật nuôi nào? Bạn nói tên, tả dấu hiệu hoặc gửi ảnh cũng được.';
const PHOTO_RESULT_MISSING_QUESTION =
  'Ảnh bạn gửi chưa có kết quả chẩn đoán nên mình chưa biết đó là bệnh gì. Bạn chờ có kết quả hoặc chụp lại ảnh rõ hơn rồi hỏi tiếp nhé.';
const ASK_OFFICER =
  'Bạn mang nhãn sản phẩm tới hỏi cán bộ khuyến nông hoặc thú y ở xã, nhớ nói ngày dùng và dùng cho cây hay con nào. Trong lúc chờ, bạn chưa nên thu hoạch, bán hay ăn.';
const NO_UNIT_YET =
  'Hồ sơ của bạn chưa có cây hay con nào nên mình chưa kiểm tra được. Bạn kể đang trồng hoặc nuôi gì, ở đâu, để mình ghi lại nhé.';
const DECLARE_CROP_FIRST =
  'Khi đã chọn được ngày, bạn nói ví dụ "Ngày mai tôi trồng rau cải" để mình ghi vào hồ sơ và lập lịch chăm sóc.';
const CAPABILITIES =
  'Bạn có thể hỏi mình về sâu bệnh, cách chăm sóc cây và vật nuôi, hỏi lịch việc hôm nay, hoặc kể việc vừa làm để mình ghi vào hồ sơ.';
const SMALL_TALK: Record<SmallTalk, string> = {
  GREETING: `Chào bạn! ${CAPABILITIES}`,
  HELP: CAPABILITIES,
  THANKS: 'Không có gì. Cần hỏi hay ghi việc gì, bạn cứ nói với mình nhé.',
  REPEAT: `Mình chưa nói gì trong cuộc trò chuyện này. ${CAPABILITIES}`,
};
const GARDEN_PENDING_FIELDS: Record<string, true> = {
  location: true,
  plannedStart: true,
  areaM2: true,
  crops: true,
  soilType: true,
  baselineInputNote: true,
  purpose: true,
};
const USE_NOW_SKIP_OPTIONS = [{ value: 'tra_loi_luon', label: 'Trả lời luôn' }];
const USE_NOW_INTERRUPT_INTENTS = new Set([
  'safety_check',
  'request_care_plan',
  'onboarding_conversation',
  'update_household_profile',
  'declare_farm_profile',
  'update_farm_profile',
  'update_production_unit',
  'reschedule_care_task',
]);

interface UseNowState {
  originalQuestion: string;
  answers: string[];
  pendingQuestion: number;
}

@Injectable()
export class AssistantService {
  private readonly planRunner: AssistantPlanRunner;
  private readonly history: AssistantConversationHistory;

  constructor(
    @Inject(ADVISORY_REPOSITORY)
    private readonly repo: AdvisoryRepository,
    private readonly households: HouseholdService,
    private readonly advisory: AdvisoryService,
    private readonly capture: CaptureService,
    private readonly contextBuilder: ContextBuilder,
    @Inject(INTENT_EXTRACTION_PORT)
    private readonly ai: IntentExtractionPort,
    @Inject(SAFETY_DECISION_PORT)
    private readonly safety: SafetyDecisionPort,
    @Inject(CARE_PLANNING_PORT)
    private readonly carePlanning: CarePlanningPort,
    private readonly sessionContext: SessionContextService,
    @Optional()
    @Inject(TOOL_PLANNER_PORT)
    planner?: ToolPlannerPort,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly quota?: QuotaService,
    @Optional() private readonly weather?: WeatherService,
  ) {
    this.history = new AssistantConversationHistory(repo);
    this.planRunner = new AssistantPlanRunner({
      prisma,
      planner,
      capture,
      safety,
      advisoryWithDraftReminder: (request) =>
        this.advisoryWithDraftReminder(request),
      harvestSafetyResult: (actor, question, unitId, siteId) =>
        this.harvestSafetyResult(actor, question, unitId, siteId),
      clarifyPicker,
      planFlow: (route) => this.planFlow(route),
      captureFlow: (captureInput, snapshot, sessionId) =>
        this.captureFlow(captureInput, snapshot, sessionId),
      weather: this.weather,
    });
  }

  async sendMessage(
    actor: AuthenticatedActor,
    input: SendAssistantMessageInput,
    onPartial?: (text: string) => void,
  ): Promise<AssistantResponse> {
    const holder: { charge?: TurnCharge; conversationId?: string } = {};
    try {
      return await this.runSendMessage(actor, input, onPartial, holder);
    } catch (error) {
      if (
        error instanceof DomainError &&
        error.code === 'AI_DAILY_LIMIT' &&
        holder.conversationId
      ) {
        return {
          kind: 'ANSWER',
          conversationId: holder.conversationId,
          answer: {
            text: AI_DAILY_LIMIT_ANSWER,
            citations: [],
            answerKind: 'FALLBACK',
          },
        };
      }
      throw error;
    } finally {
      if (holder.charge) await this.quota?.settle(holder.charge);
    }
  }

  private async runSendMessage(
    actor: AuthenticatedActor,
    input: SendAssistantMessageInput,
    onPartial: ((text: string) => void) | undefined,
    holder: { charge?: TurnCharge; conversationId?: string },
  ): Promise<AssistantResponse> {
    const choiceValue = input.choice?.value?.trim();
    const text = (
      input.text ??
      input.choice?.label ??
      choiceValue ??
      input.transcript ??
      ''
    ).trim();
    if (!text) {
      throw badRequest('MESSAGE_REQUIRED', 'Cần gửi nội dung tin nhắn.');
    }
    const modality = resolveModality(input);
    const requestedConversationId =
      input.conversationId ??
      (input.captureSessionId
        ? await this.capture.getConversationIdForSession(
            actor,
            input.captureSessionId,
          )
        : null) ??
      undefined;
    if (input.clientMessageId && !requestedConversationId) {
      throw badRequest(
        'CLIENT_MESSAGE_ID_REQUIRES_CONVERSATION',
        'clientMessageId chỉ dùng để retry idempotent khi đã có conversationId.',
      );
    }
    const { household } = await this.households.getHousehold(actor.householdId);

    let conversation = requestedConversationId
      ? await this.repo.findConversationById(requestedConversationId)
      : null;
    if (requestedConversationId) {
      if (!conversation || conversation.householdId !== actor.householdId) {
        throw notFound(
          'CONVERSATION_NOT_FOUND',
          'Không tìm thấy cuộc trò chuyện.',
        );
      }
      if (conversation.status === 'CLOSED') {
        throw badRequest('CONVERSATION_CLOSED', 'Cuộc trò chuyện đã đóng.');
      }
    } else {
      conversation = await this.repo.createConversation(
        actor.householdId,
        {
          screen: input.screenContext?.screen,
          speciesId: input.screenContext?.speciesId,
          farmId: input.screenContext?.farmId,
          siteId: input.screenContext?.siteId,
          unitId: input.screenContext?.unitId,
          location: {
            provinceCode: household.provinceCode,
            communeCode: household.communeCode,
          },
        },
        actor.accountId,
      );
    }

    if (input.clientMessageId) {
      const replay = await this.history.replayIfPresent(
        conversation.id,
        input.clientMessageId,
      );
      if (replay) return replay;
    }

    holder.conversationId = conversation.id;
    const charge = createTurnCharge(
      input.clientMessageId
        ? sha256Hex(
            JSON.stringify([conversation.id, input.clientMessageId, text]),
          )
        : uuidv7(),
    );
    holder.charge = charge;

    const built = await this.contextBuilder.buildWithRefs(actor.householdId, {
      farmId: input.screenContext?.farmId,
      siteId: input.screenContext?.siteId,
      unitId: input.screenContext?.unitId,
      speciesId: input.screenContext?.speciesId,
      screen: input.screenContext?.screen,
    });
    const snapshot = built.snapshot;

    let core: CoreAnswer;
    let primaryIntent = 'blocked';
    let primaryMode: IntentMode = 'UNCERTAIN';
    let modelVersion = 'policy.v1';
    let promptVersion = 'assistant.v1';
    let kbVersion = 'none';
    let extraMetadata: Record<string, unknown> = {};
    const session = await this.sessionContext.load(
      actor.householdId,
      conversation.id,
    );

    const resumedCheck = resumeGardenCheck(
      session,
      snapshot,
      text,
      choiceValue,
    );
    const checkKind = gardenCheckKind(text);
    const gardenCheck: GardenCheckState | null =
      resumedCheck ?? (checkKind ? { kind: checkKind, question: text } : null);

    // Read without the model: it is instant and never mistaken for new work.
    const currentDraft = draftOnScreen(session);
    const draft = input.choice ? null : currentDraft;
    const command =
      draft && draftCommand(text, draft.awaitingFix ? 'PROPOSAL' : draft.kind);
    const humanMedicine = asksHumanMedicine(text);
    const prescription = asksForPrescription(text);
    const unsupported = command
      ? null
      : this.planRunner.refuseUnsupported(text);
    const refused = humanMedicine || prescription || unsupported;
    const talk = input.choice ? null : smallTalk(text);
    const schedule = input.choice
      ? null
      : answerScheduleQuestion(text, snapshot, toVietnamDateString());
    const profileEditPrompt =
      /^(?:(?:toi|minh|em)\s+)?(?:muon\s+)?(?:sua|cap nhat|doi|thay doi)\s+thong tin\s+ca nhan[.!?]*$/.test(
        normalizeText(text),
      );
    const pendingReply = resolvePendingReply(session, text);
    const turnRequestId = uuidv7();

    // A button is pressed as it is, except the one that says which work was
    // meant: that only makes sense together with the sentence before it.
    const awaitingItem = currentDraft?.awaitingItem === true;
    const openDraft =
      !command &&
      !refused &&
      !talk &&
      (currentDraft || this.planRunner.ready) &&
      (!input.choice || awaitingItem || currentDraft?.awaitingFix)
        ? await this.capture.findContinuableSession(
            actor,
            conversation.id,
            currentDraft?.captureSessionId ?? input.captureSessionId,
            {
              includeDraftEntityTypes: true,
              includeDraftFields: true,
              includePendingSlot: true,
            },
          )
        : null;
    const quick =
      openDraft !== null &&
      !awaitingItem &&
      !schedule &&
      !resumedCheck &&
      !pendingReply &&
      // Another question may have been asked since, about the very same beds.
      isQuickDraftReply(
        text,
        !currentDraft && lastReply(session)?.core.kind === 'CLARIFY'
          ? { ...openDraft, options: undefined }
          : openDraft,
      );
    const viaModel =
      openDraft !== null &&
      (!input.choice || awaitingItem) &&
      !quick &&
      !schedule &&
      !resumedCheck &&
      !pendingReply &&
      !profileEditPrompt;
    if (viaModel && hasQuestionCue(text)) this.advisory.prepare(text);
    const read = viaModel
      ? await this.planRunner.tryPlanTurn({
          actor,
          conversationId: conversation.id,
          text: awaitingItem ? withAwaitedSentence(session, text) : text,
          modality,
          snapshot,
          session,
          openCapture: openDraft,
          screenContext: input.screenContext,
          captureSessionId: input.captureSessionId,
          requestedUnitId: built.requestedUnitId,
          requestedSiteId: built.requestedSiteId,
          householdName: household.displayName,
          requestId: turnRequestId,
          onPartial,
          charge,
        })
      : null;
    // Reading it a second time with the older reader would cost another call
    // and file a correction as new work, so the local rules have the last word.
    const modelFailed = viaModel && read === null && this.planRunner.ready;
    const outOfTurns = read !== null && OUT_OF_TURNS[read.primaryIntent];
    const understood = outOfTurns ? null : read;

    // Only when the model could not read the reply: the local rules, taking
    // exactly the sentences they always took.
    const byRules = draft !== null && !understood && !quick && !awaitingItem;
    const fixing =
      byRules &&
      (draft.awaitingFix || (modelFailed && isCorrection(text))) &&
      !hasQuestionCue(text)
        ? openDraft
        : null;
    const fixed = fixing
      ? await this.captureFlow(
          {
            actor,
            conversationId: conversation.id,
            text: `Không phải, ${text}`,
            modality,
            extraction: {
              ...askExtraction(text, 'assistant-draft-command.v1'),
              items: [],
            },
            screenContext: input.screenContext,
          },
          snapshot,
          fixing.sessionId,
        )
      : null;
    const short = text.split(/\s+/).length <= 14 && !hasQuestionCue(text);
    const putsOff = isSoftDeferReplyText(text) || isReviewReplyText(text);
    const openCapture =
      byRules && !schedule && (short || putsOff) ? openDraft : null;
    const tellsScale =
      openCapture !== null &&
      (await this.capture.tellsPlantingScale(
        actor,
        openCapture.sessionId,
        text,
      ));
    const directCapture =
      tellsScale ||
      Boolean(
        openCapture?.pendingSlot &&
          (putsOff ||
            (GARDEN_PENDING_FIELDS[openCapture.pendingSlot] && short)),
      );

    if (humanMedicine) {
      primaryMode = 'ASK';
      core = {
        kind: 'BLOCKED',
        blockedReason: 'OUT_OF_SCOPE',
        policyVersion: ASSISTANT_SCOPE_POLICY_VERSION,
        answer: {
          text: OUT_OF_SCOPE_ANSWER,
          citations: [],
          answerKind: 'REFUSED',
        },
      };
      promptVersion = ASSISTANT_SCOPE_POLICY_VERSION;
    } else if (prescription) {
      primaryMode = 'SAFETY_CHECK';
      core = {
        kind: 'BLOCKED',
        blockedReason: 'PRESCRIPTION_NOT_ALLOWED',
        policyVersion: 'safety.prescription.v1',
        answer: {
          text: SAFETY_REFUSAL_ANSWER,
          citations: [],
          answerKind: 'REFUSED',
        },
      };
      promptVersion = 'assistant-prescription.v1';
    } else if (draft && command) {
      primaryIntent = 'draft_command';
      core = await runDraftCommand(this.capture, actor, draft, command);
      promptVersion = 'assistant-draft-command.v1';
      extraMetadata = { awaitingFix: core.kind === 'CLARIFY' };
    } else if (unsupported) {
      core = unsupported.core;
      modelVersion = unsupported.modelVersion;
      promptVersion = unsupported.promptVersion;
      primaryIntent = unsupported.primaryIntent;
      primaryMode = unsupported.primaryMode;
      extraMetadata = unsupported.extraMetadata;
    } else if (understood && openDraft) {
      core = understood.core;
      modelVersion = understood.modelVersion;
      promptVersion = understood.promptVersion;
      kbVersion = understood.kbVersion;
      primaryIntent = understood.primaryIntent;
      primaryMode = understood.primaryMode;
      extraMetadata = understood.extraMetadata;
      if (
        !understood.draftHandled &&
        nothingFixed(core, openDraft, isCorrection(text))
      ) {
        core = askWhatToFix(openDraft.sessionId, openDraft.draftVersion);
        extraMetadata = { ...extraMetadata, awaitingFix: true };
      }
    } else if (quick && openDraft) {
      primaryIntent = 'capture';
      primaryMode = 'LOG';
      const planned = currentDraft?.awaitingFix
        ? pressToFix(text, openDraft)
        : undefined;
      const routed = await this.captureFlow(
        {
          actor,
          conversationId: conversation.id,
          text,
          modality,
          extraction: askExtraction(text, 'assistant-capture-direct.v1'),
          screenContext: input.screenContext,
          ...(planned ? { planned } : {}),
        },
        snapshot,
        openDraft.sessionId,
      );
      core = routed.core;
      modelVersion = routed.modelVersion;
      promptVersion = routed.promptVersion;
      kbVersion = routed.kbVersion;
    } else if (fixed && fixed.core.draftVersion !== draft?.draftVersion) {
      primaryIntent = 'draft_command';
      core = fixed.core;
      promptVersion = 'assistant-draft-command.v1';
    } else if (talk) {
      primaryIntent = 'small_talk';
      const repeated = talk === 'REPEAT' ? lastReply(session) : null;
      core =
        repeated?.core ??
        this.appendOpenDraftReminder(
          {
            core: systemAnswer(SMALL_TALK[talk]),
            modelVersion,
            promptVersion,
            kbVersion,
          },
          await this.capture.findContinuableSession(
            actor,
            conversation.id,
            input.captureSessionId,
            { includeDraftEntityTypes: true },
          ),
        ).core;
      promptVersion = 'assistant-small-talk.v1';
      extraMetadata = repeated?.state ?? {};
    } else if (schedule) {
      primaryIntent = 'schedule_question';
      primaryMode = 'ASK';
      core = systemAnswer(
        schedule.text,
        schedule.planIds.map((id) => ({
          source: 'care_plan',
          type: 'CARE_PLAN',
          id,
        })),
      );
      if (openDraft) {
        core = withNote(core, openDraftReminder(openDraft), 'AFTER');
      }
      promptVersion = 'assistant-schedule.v1';
      kbVersion = 'household:care-plan';
    } else if (gardenCheck) {
      primaryIntent =
        gardenCheck.kind === 'HARVEST' ? 'safety_check' : 'ask_question';
      primaryMode = gardenCheck.kind === 'HARVEST' ? 'SAFETY_CHECK' : 'ASK';
      const routed = await this.runGardenCheck(gardenCheck, {
        actor,
        conversationId: conversation.id,
        text: gardenCheck.question,
        modality,
        snapshot,
        extraction: askExtraction(text, 'assistant-garden-check.v1'),
        primaryIntent,
        session,
        followUp: null,
        screenContext: input.screenContext,
        captureSessionId: input.captureSessionId,
        requestedUnitId: gardenCheck.unitId ?? built.requestedUnitId,
        requestedSiteId: gardenCheck.unitId ? undefined : built.requestedSiteId,
        charge,
      });
      core = routed.core;
      modelVersion = routed.modelVersion;
      promptVersion = routed.promptVersion;
      kbVersion = routed.kbVersion;
      // Kept so "Ghi nhận sản phẩm" still knows the sentence and the crop.
      extraMetadata = { gardenCheck: routed.gardenCheck ?? gardenCheck };
    } else if (outOfTurns && read && openDraft && !directCapture) {
      ({ core, modelVersion, promptVersion, kbVersion } = read);
      ({ primaryIntent, primaryMode, extraMetadata } = read);
      core = withNote(core, openDraftReminder(openDraft), 'AFTER');
    } else if (
      modelFailed &&
      openDraft &&
      !directCapture &&
      !hasQuestionCue(text)
    ) {
      // A card with nothing left to ask can only be waiting for a correction.
      const complete = !openDraft.pendingSlot;
      core = complete
        ? askWhatToFix(openDraft.sessionId, openDraft.draftVersion)
        : askDraftAgain(openDraft);
      promptVersion = 'assistant-draft-command.v1';
      extraMetadata = complete ? { awaitingFix: true } : {};
    } else if (awaitingItem && currentDraft) {
      // Half a sentence: the rules would read the name of the work as a value.
      core = askWhatToFix(
        currentDraft.captureSessionId,
        currentDraft.draftVersion,
      );
      promptVersion = 'assistant-draft-command.v1';
      extraMetadata = { awaitingFix: true };
    } else if (directCapture && openCapture) {
      primaryIntent = 'capture';
      primaryMode = 'LOG';
      const routed = await this.captureFlow(
        {
          actor,
          conversationId: conversation.id,
          text,
          modality,
          extraction: askExtraction(text, 'assistant-capture-direct.v1'),
          screenContext: input.screenContext,
          captureSessionId: input.captureSessionId,
        },
        snapshot,
        openCapture.sessionId,
      );
      core = routed.core;
      modelVersion = routed.modelVersion;
      promptVersion = routed.promptVersion;
      kbVersion = routed.kbVersion;
    } else if (choiceValue === 'ask_safety') {
      primaryIntent = 'safety_check';
      primaryMode = 'SAFETY_CHECK';
      core = {
        kind: 'ANSWER',
        policyVersion: ASSISTANT_POLICY_VERSION,
        answer: { text: ASK_OFFICER, citations: [], answerKind: 'ESCALATE' },
      };
      promptVersion = 'assistant-safety.v1';
    } else if (choiceValue === 'record_application') {
      primaryIntent = 'record_input_application';
      primaryMode = 'LOG';
      const asked = lastGardenCheck(session);
      const told =
        asked?.question ??
        (await this.history.findPreviousUserText(conversation.id)) ??
        text;
      const unitId =
        asked?.unitId ??
        unitAskedAbout(snapshot, told, built.requestedUnitId).unit?.id;
      const routed = await this.captureFlow(
        {
          actor,
          conversationId: conversation.id,
          text: told,
          modality: 'TEXT',
          extraction: {
            ...askExtraction(told, 'assistant-record-application.v1'),
            mode: 'LOG',
            items: [
              {
                intent: 'record_input_application',
                slots: {},
                confidence: 1,
                rawQuote: told,
              },
            ],
          },
          screenContext: {
            ...input.screenContext,
            ...(unitId ? { unitId } : {}),
          },
          captureSessionId: input.captureSessionId,
        },
        snapshot,
      );
      core = routed.core;
      modelVersion = routed.modelVersion;
      promptVersion = routed.promptVersion;
      kbVersion = routed.kbVersion;
    } else if (choiceValue === 'ask_question' || choiceValue === 'capture') {
      const sourceText =
        (await this.history.findPreviousUserText(conversation.id)) ?? text;
      if (choiceValue === 'ask_question') {
        primaryIntent = 'ask_question';
        primaryMode = 'ASK';
        const routed = await this.route({
          actor,
          conversationId: conversation.id,
          text: sourceText,
          modality,
          snapshot,
          extraction: askExtraction(sourceText, 'assistant-clarify-choice.v1'),
          primaryIntent,
          session,
          followUp: resolveFollowUp(session, sourceText),
          onPartial,
          screenContext: input.screenContext,
          captureSessionId: input.captureSessionId,
          requestedUnitId: built.requestedUnitId,
          requestedSiteId: built.requestedSiteId,
          charge,
        });
        core = routed.core;
        modelVersion = routed.modelVersion;
        promptVersion = routed.promptVersion;
        kbVersion = routed.kbVersion;
        extraMetadata = routed.followUp ? { followUp: routed.followUp } : {};
      } else {
        const extraction = guardPlannedCrops(
          sourceText,
          await this.ai.extract(sourceText, {
            householdId: actor.householdId,
            conversationId: conversation.id,
            policyVersion: ASSISTANT_POLICY_VERSION,
            kbVersion: 'none',
          }),
        );
        const captureExtraction: IntentExtractionResult = {
          ...extraction,
          items: extraction.items.filter((item) =>
            isAllowedIntent(item.intent),
          ),
        };
        if (captureExtraction.items.length === 0) {
          primaryIntent = 'uncertain';
          primaryMode = 'UNCERTAIN';
          core = {
            kind: 'CLARIFY',
            policyVersion: ASSISTANT_POLICY_VERSION,
            clarification: {
              question:
                'Bạn hãy nói rõ việc muốn ghi nhận, ví dụ: "Hôm nay tưới nước cho cải ngọt".',
              options: [],
            },
          };
          promptVersion = 'assistant-clarify.v1';
        } else {
          primaryIntent = selectPrimaryIntent(captureExtraction);
          primaryMode = modeForIntent(primaryIntent);
          const routed = await this.captureFlow(
            {
              actor,
              conversationId: conversation.id,
              text: sourceText,
              modality: 'TEXT',
              extraction: captureExtraction,
              screenContext: input.screenContext,
              captureSessionId: input.captureSessionId,
            },
            snapshot,
          );
          core = routed.core;
          modelVersion = routed.modelVersion;
          promptVersion = routed.promptVersion;
          kbVersion = routed.kbVersion;
        }
      }
    } else if (input.choice && currentDraft && choiceValue) {
      primaryIntent = 'capture';
      primaryMode = 'LOG';
      const routed = await this.captureFlow(
        {
          actor,
          conversationId: conversation.id,
          text,
          modality,
          extraction: askExtraction(text, 'assistant-capture-choice.v1'),
          screenContext: input.screenContext,
          captureSessionId: input.captureSessionId,
        },
        snapshot,
        currentDraft.captureSessionId,
      );
      core = routed.core;
      modelVersion = routed.modelVersion;
      promptVersion = routed.promptVersion;
      kbVersion = routed.kbVersion;
    } else {
      // Search starts while the model is still reading the question.
      if (!viaModel && hasQuestionCue(text)) this.advisory.prepare(text);
      const planOutcome =
        !viaModel && !profileEditPrompt && !pendingReply
          ? await this.planRunner.tryPlanTurn({
              actor,
              conversationId: conversation.id,
              text,
              modality,
              snapshot,
              session,
              openCapture: null,
              draftSessionId: draft?.captureSessionId,
              screenContext: input.screenContext,
              captureSessionId: input.captureSessionId,
              requestedUnitId: built.requestedUnitId,
              requestedSiteId: built.requestedSiteId,
              householdName: household.displayName,
              requestId: turnRequestId,
              onPartial,
              charge,
            })
          : null;
      if (planOutcome) {
        core = planOutcome.core;
        modelVersion = planOutcome.modelVersion;
        promptVersion = planOutcome.promptVersion;
        kbVersion = planOutcome.kbVersion;
        primaryIntent = planOutcome.primaryIntent;
        primaryMode = planOutcome.primaryMode;
        extraMetadata = planOutcome.extraMetadata;
      } else {
        let extraction: IntentExtractionResult =
          pendingReply || modelFailed
            ? askExtraction(text, 'assistant-follow-up.v1')
            : profileEditPrompt
              ? {
                  mode: 'PROFILE',
                  confidence: 0.95,
                  items: [
                    {
                      intent: 'update_household_profile',
                      slots: { rawText: text },
                      confidence: 0.95,
                      rawQuote: text,
                    },
                  ],
                  modelVersion: 'policy.v1',
                  promptVersion: 'assistant-profile-edit.v1',
                }
              : guardPlannedCrops(
                  text,
                  await this.ai.extract(
                    text,
                    {
                      requestId: turnRequestId,
                      householdId: actor.householdId,
                      conversationId: conversation.id,
                      policyVersion: ASSISTANT_POLICY_VERSION,
                      kbVersion: 'none',
                    },
                    sessionTurns(session, {
                      redactNames: [household.displayName],
                    }),
                  ),
                );
        const followUp =
          pendingReply ??
          resolveFollowUp(
            session,
            text,
            extraction.standaloneQuestion,
            mentionsSpecies(text) &&
              !/^(?:the|con|vay)\b/.test(normalizeText(text)),
          );
        if (
          !pendingReply &&
          dependsOnSession(text) &&
          selectPrimaryIntent(extraction) === 'uncertain'
        ) {
          extraction = askExtraction(text, 'assistant-follow-up.v1');
        }
        // Without the planner, "cách nuôi vịt đẻ" reads as a herd just started.
        if (!pendingReply && asksHowTo(text)) {
          extraction = askExtraction(text, 'assistant-how-to.v1');
        }
        primaryIntent = selectPrimaryIntent(extraction);
        primaryMode = resolveExtractionMode(extraction, primaryIntent);
        if (isApplicationConsequenceQuestion(text)) {
          primaryIntent = 'safety_check';
          primaryMode = 'SAFETY_CHECK';
        }
        const pendingUseNow = this.pendingUseNow(session);
        const useNowQuestion = input.choice
          ? { triggered: false, question: text }
          : stripUseNowTrigger(text);
        const skipUseNowContext =
          choiceValue === 'tra_loi_luon' || isUseNowSkipReply(text);
        if (
          pendingUseNow &&
          !USE_NOW_INTERRUPT_INTENTS.has(primaryIntent) &&
          primaryMode !== 'SAFETY_CHECK' &&
          (skipUseNowContext || !hasQuestionCue(text))
        ) {
          primaryIntent = 'ask_question';
          primaryMode = 'ASK';
          const routed = skipUseNowContext
            ? await this.answerWithUseNowContext({
                actor,
                conversationId: conversation.id,
                originalQuestion: pendingUseNow.originalQuestion,
                answers: pendingUseNow.answers,
                snapshot,
                screenContext: input.screenContext,
                captureSessionId: input.captureSessionId,
                requestedUnitId: built.requestedUnitId,
                requestedSiteId: built.requestedSiteId,
                charge,
              })
            : await this.advanceUseNow({
                actor,
                conversationId: conversation.id,
                text,
                state: pendingUseNow,
                snapshot,
                screenContext: input.screenContext,
                captureSessionId: input.captureSessionId,
                requestedUnitId: built.requestedUnitId,
                requestedSiteId: built.requestedSiteId,
                charge,
              });
          core = routed.core;
          modelVersion = routed.modelVersion;
          promptVersion = routed.promptVersion;
          kbVersion = routed.kbVersion;
          extraMetadata = routed.useNowState
            ? { useNow: routed.useNowState }
            : {};
        } else if (
          useNowQuestion.triggered &&
          !USE_NOW_INTERRUPT_INTENTS.has(primaryIntent) &&
          primaryMode !== 'SAFETY_CHECK'
        ) {
          primaryIntent = 'ask_question';
          primaryMode = 'ASK';
          const questionLimit = Math.min(
            HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.q_max,
            HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.questions.length,
          );
          if (mentionsSpecies(useNowQuestion.question) || questionLimit === 0) {
            const routed = await this.answerWithUseNowContext({
              actor,
              conversationId: conversation.id,
              originalQuestion: useNowQuestion.question,
              answers: [],
              snapshot,
              screenContext: input.screenContext,
              captureSessionId: input.captureSessionId,
              requestedUnitId: built.requestedUnitId,
              requestedSiteId: built.requestedSiteId,
              charge,
            });
            core = routed.core;
            modelVersion = routed.modelVersion;
            promptVersion = routed.promptVersion;
            kbVersion = routed.kbVersion;
          } else {
            core = {
              kind: 'CLARIFY',
              policyVersion: ASSISTANT_POLICY_VERSION,
              clarification: {
                question:
                  HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.questions[0] ?? '',
                options: USE_NOW_SKIP_OPTIONS,
              },
            };
            modelVersion = 'policy.v1';
            promptVersion = 'assistant-use-now.v1';
            kbVersion = 'none';
            extraMetadata = {
              useNow: {
                originalQuestion: useNowQuestion.question,
                answers: [],
                pendingQuestion: 0,
              } satisfies UseNowState,
            };
          }
        } else {
          const routed = await this.route({
            actor,
            conversationId: conversation.id,
            text: useNowQuestion.triggered ? useNowQuestion.question : text,
            modality,
            snapshot,
            extraction,
            primaryIntent,
            session,
            followUp,
            onPartial,
            screenContext: input.screenContext,
            captureSessionId: input.captureSessionId,
            requestedUnitId: built.requestedUnitId,
            requestedSiteId: built.requestedSiteId,
            charge,
          });
          core = routed.core;
          modelVersion = routed.modelVersion;
          promptVersion = routed.promptVersion;
          kbVersion = routed.kbVersion;
          extraMetadata = {
            ...(routed.followUp ? { followUp: routed.followUp } : {}),
            ...(routed.gardenCheck ? { gardenCheck: routed.gardenCheck } : {}),
          };
        }
        // "Không phải" that changed nothing: showing the same card again would
        // sound like the correction was taken.
        if (
          draft &&
          nothingFixed(
            core,
            {
              sessionId: draft.captureSessionId,
              draftVersion: draft.draftVersion,
            },
            draft.awaitingFix || isCorrection(text),
          )
        ) {
          core = askWhatToFix(draft.captureSessionId, draft.draftVersion);
          extraMetadata = { awaitingFix: true };
        }
      }
    }

    const answerText = [
      // Two answers in one reply: both were said, so both are remembered.
      core.readAnswer?.text,
      core.answer?.text ??
        core.clarification?.question ??
        (core.kind === 'BLOCKED' ? core.blockedReason : text) ??
        text,
    ]
      .filter(Boolean)
      .join('\n\n');
    const logKind = core.answer
      ? (core.answer.answerKind as AnswerKindEnum)
      : null;
    const responseWithoutIds: AssistantResponse = {
      ...core,
      conversationId: conversation.id,
      ...(extraMetadata.understanding
        ? {
            understanding: extraMetadata.understanding as NonNullable<
              AssistantResponse['understanding']
            >,
          }
        : {}),
    };

    try {
      const saved = await this.repo.appendTurn({
        conversationId: conversation.id,
        householdId: actor.householdId,
        accountId: actor.accountId,
        question: text,
        redactNames: [household.displayName],
        modality,
        clientMessageId: input.clientMessageId,
        answerText,
        answerKind: logKind,
        citations: core.answer?.citations ?? [],
        kbVersion: core.answer?.kbVersion ?? kbVersion,
        modelVersion: core.answer?.modelVersion ?? modelVersion,
        promptVersion: core.answer?.promptVersion ?? promptVersion,
        policyVersion: core.policyVersion,
        metadata: {
          kind: core.kind,
          intent: primaryIntent,
          mode: primaryMode,
          policyVersion: core.policyVersion,
          contextVersion: snapshot.version,
          assistantResponse: responseWithoutIds,
          ...extraMetadata,
        },
      });
      return {
        ...responseWithoutIds,
        messageId: saved.assistantMessage.id,
        ...(saved.answerLog ? { answerId: saved.answerLog.id } : {}),
      };
    } catch (error) {
      if (input.clientMessageId && isUniqueViolation(error)) {
        const replay = await this.history.replayIfPresent(
          conversation.id,
          input.clientMessageId,
        );
        if (replay) return replay;
      }
      throw error;
    }
  }

  private async runGardenCheck(
    check: GardenCheckState,
    input: RouteInput,
  ): Promise<RoutedAnswer> {
    const { snapshot } = input;
    if (check.kind === 'HARVEST') return this.route(input);
    const { unit, choices } = unitAskedAbout(
      snapshot,
      check.question,
      input.requestedUnitId,
    );
    if (!unit) {
      return choices.length > 0
        ? askWhichUnit(check, choices)
        : policyAnswer(NO_UNIT_YET, 'FALLBACK');
    }
    const label = unitLabel(snapshot, unit);
    if (check.kind === 'STANDARDS') {
      const review = await this.safety.reviewStandards({
        householdId: input.actor.householdId,
        accountId: input.actor.accountId,
        unitId: unit.id,
        unitLabel: label,
      });
      return policyAnswer(review.text, 'GROUNDED', review);
    }
    const product = check.product ?? productNamedIn(check.question);
    if (!product) {
      return gardenCheckClarify(
        'Bạn đang dùng loại phân, thuốc hay sản phẩm nào? Đọc tên in trên bao bì giúp mình nhé.',
        [],
        { ...check, unitId: unit.id, awaiting: 'PRODUCT' },
      );
    }
    const review = await this.safety.reviewProduct({
      householdId: input.actor.householdId,
      unitId: unit.id,
      unitLabel: label,
      productText: product,
    });
    if (review) return policyAnswer(review.text, 'GROUNDED', review);
    const advice = await this.advisoryWithDraftReminder({
      actor: input.actor,
      conversationId: input.conversationId,
      question: `Dùng ${product} cho ${unit.speciesLabel} có phù hợp không, cần lưu ý gì?`,
      screenContext: input.screenContext,
      snapshot,
      captureSessionId: input.captureSessionId,
      requestedUnitId: unit.id,
      charge: input.charge,
    });
    if (advice.core.answer?.quota) return advice;
    const unknown = `Mình chưa biết sản phẩm "${product}" nên chưa nói được có hợp với ${label} không.`;
    if (advice.core.answer?.answerKind !== 'GROUNDED') {
      return policyAnswer(
        `${unknown} Bạn xem nhãn có ghi dùng cho ${unit.speciesLabel} không, hoặc hỏi cán bộ khuyến nông, thú y.`,
        'FALLBACK',
      );
    }
    advice.core.answer.text = `${unknown} Thông tin tham khảo: ${advice.core.answer.text}`;
    return advice;
  }

  /** "Muốn bắt đầu trồng rau cải, nên làm thế nào?": advice, then a schedule. */
  private async adviseAndPlan(input: RouteInput): Promise<RoutedAnswer> {
    const { actor, snapshot, text } = input;
    const { unit } = unitAskedAbout(snapshot, text);
    const named = unit && namesUnit(text, unit) ? unit : undefined;
    const advice = await this.advisoryWithDraftReminder({
      actor,
      conversationId: input.conversationId,
      question: text,
      screenContext: input.screenContext,
      snapshot,
      captureSessionId: input.captureSessionId,
      requestedUnitId: named?.id,
      requestedSiteId: input.requestedSiteId,
      charge: input.charge,
    });
    const answer = advice.core.answer;
    if (advice.core.kind !== 'ANSWER' || !answer) return advice;
    if (answer.quota) return advice;
    const hasPlan = snapshot.carePlan.upcomingTasks.some(
      (task) => task.unitId === named?.id,
    );
    if (!named) {
      answer.text = `${answer.text}\n\n${DECLARE_CROP_FIRST}`;
      return advice;
    }
    if (hasPlan) return advice;
    const plan = await this.planFlow({ ...input, requestedUnitId: named.id });
    if (plan?.core.kind !== 'PROPOSAL' || !plan.core.answer) return advice;
    plan.core.answer = {
      ...plan.core.answer,
      text:
        answer.answerKind === 'GROUNDED'
          ? `${answer.text}\n\n${plan.core.answer.text}`
          : plan.core.answer.text,
      citations: answer.citations,
    };
    return plan;
  }

  /** One place for the pre-harvest conclusion and its unsaved-spray guard. */
  private async harvestSafetyResult(
    actor: AuthenticatedActor,
    question: string,
    unitId?: string,
    siteId?: string,
  ): Promise<RoutedAnswer> {
    if (
      await hasUnsavedInputApplication(this.prisma, actor.householdId, unitId)
    ) {
      return {
        ...policyAnswer(UNSAVED_SPRAY_ANSWER, 'FALLBACK'),
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-safety.v1',
        kbVersion: 'safety:unsaved-application',
      };
    }
    const evaluation = await this.safety.evaluatePreHarvest({
      householdId: actor.householdId,
      question,
      unitId,
      siteId,
    });
    const policyVersion = evaluation.policyVersion || 'safety.unknown.v1';
    if (
      evaluation.available &&
      evaluation.dataCompleteness === 'COMPLETE' &&
      evaluation.verdict &&
      evaluation.verdict !== 'C' &&
      evaluation.safeFrom
    ) {
      const remaining =
        evaluation.remainingDays !== undefined
          ? ` Còn khoảng ${evaluation.remainingDays} ngày.`
          : '';
      return {
        core: {
          kind: 'ANSWER',
          policyVersion,
          answer: {
            text: `Theo dữ liệu đã ghi, có thể thu hoạch an toàn từ ${evaluation.safeFrom}.${remaining}`,
            citations: evaluation.evidenceRefs.map((ref) => ({
              source: 'safety_decision',
              type: ref.type,
              id: ref.id,
            })),
            answerKind: 'GROUNDED',
            modelVersion: 'policy.v1',
            promptVersion: 'assistant-safety.v1',
            kbVersion: `safety:${policyVersion}`,
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-safety.v1',
        kbVersion: `safety:${policyVersion}`,
      };
    }
    if (evaluation.verdict === 'C') {
      return {
        core: {
          kind: 'BLOCKED',
          blockedReason: 'SAFETY_VERDICT_C',
          policyVersion,
          answer: {
            text:
              evaluation.message ??
              'Mình chưa thể nói là thu hoạch được. Bạn chờ hết thời gian cách ly nhé.',
            citations: evaluation.evidenceRefs.map((ref) => ({
              source: 'safety_decision',
              type: ref.type,
              id: ref.id,
            })),
            answerKind: 'REFUSED',
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-safety.v1',
        kbVersion: `safety:${policyVersion}`,
      };
    }
    if (!evaluation.available) {
      return {
        core: {
          kind: 'BLOCKED',
          blockedReason: 'SAFETY_DECISION_UNAVAILABLE',
          policyVersion,
          answer: {
            text: SAFETY_CONCLUSION_REFUSAL_ANSWER,
            citations: [],
            answerKind: 'FALLBACK',
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-safety.v1',
        kbVersion: `safety:${policyVersion}`,
      };
    }
    return {
      core: {
        kind: 'CLARIFY',
        blockedReason: 'SAFETY_DATA_INCOMPLETE',
        policyVersion,
        clarification: {
          question:
            evaluation.message ??
            'Mình chưa rõ tên sản phẩm và thời gian cách ly của lần dùng này. Bạn cho mình biết tên sản phẩm và ngày dùng nhé.',
          options: [
            {
              value: 'record_application',
              label: 'Ghi nhận sản phẩm/ngày phun',
            },
            { value: 'ask_safety', label: 'Hỏi cán bộ khuyến nông' },
          ],
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-safety.v1',
      kbVersion: `safety:${policyVersion}`,
    };
  }

  private async route(input: RouteInput): Promise<RoutedAnswer> {
    const { actor, text, snapshot, primaryIntent, extraction } = input;
    const screen = input.screenContext;
    const mode = resolveExtractionMode(extraction, primaryIntent);
    const confidence = Number.isFinite(extraction.confidence)
      ? extraction.confidence
      : 1;
    const captureItems = extraction.items.filter((item) =>
      isAllowedIntent(item.intent),
    );
    const hasAskItem = extraction.items.some(
      (item) => item.intent === 'ask_question',
    );

    if (primaryIntent === 'safety_check' || mode === 'SAFETY_CHECK') {
      if (
        extraction.items.some(
          (item) => item.intent === 'record_input_application',
        )
      ) {
        return policyAnswer(UNSAVED_SPRAY_ANSWER, 'FALLBACK');
      }
      const { unit, choices } = unitAskedAbout(
        snapshot,
        text,
        input.requestedUnitId,
      );
      if (!unit && !input.requestedSiteId && choices.length > 1) {
        return askWhichUnit({ kind: 'HARVEST', question: text }, choices);
      }
      return this.harvestSafetyResult(
        actor,
        text,
        unit?.id ?? input.requestedUnitId,
        input.requestedSiteId,
      );
    }

    if (
      primaryIntent === 'ask_question' ||
      primaryIntent === 'uncertain' ||
      mode === 'ASK' ||
      mode === 'UNCERTAIN'
    ) {
      const dataAnswer = answerHouseholdDataQuestion(text, snapshot);
      if (dataAnswer) {
        const open = await this.capture.findContinuableSession(
          actor,
          input.conversationId,
          input.captureSessionId,
          { includeDraftEntityTypes: true },
        );
        return this.appendOpenDraftReminder(dataAnswer, open);
      }
    }

    if (asksHowToPlant(text)) return this.adviseAndPlan(input);

    const captureMode = mode === 'LOG' || mode === 'PLAN' || mode === 'PROFILE';
    // Short replies during a pending capture often come back from intent
    // extraction as uncertain or low-confidence. An open session tied to this
    // conversation is the stronger signal: continue filling its draft instead
    // of showing a generic picker.
    const canContinueOpenCapture =
      (captureMode || mode === 'UNCERTAIN' || primaryIntent === 'uncertain') &&
      !(mode === 'UNCERTAIN' && hasQuestionCue(text));
    if (canContinueOpenCapture) {
      const open = await this.capture.findContinuableSession(
        actor,
        input.conversationId,
        input.captureSessionId,
      );
      if (open) {
        return this.captureFlow(input, snapshot, open.sessionId);
      }
    }
    if (mode === 'UNCERTAIN' || primaryIntent === 'uncertain') {
      return clarifyPicker();
    }
    if (captureMode && confidence < CAPTURE_MODE_ASK_CONFIDENCE) {
      return clarifyPicker();
    }
    if (captureMode && confidence < CAPTURE_MODE_AUTO_CONFIDENCE) {
      return clarifyPicker();
    }
    if (captureMode && captureItems.length > 0 && hasAskItem) {
      return mixedChoicePicker();
    }

    if (mode === 'PLAN' || primaryIntent === 'request_care_plan') {
      const planned = await this.planFlow(input);
      if (planned) return planned;
      return this.advisoryWithDraftReminder({
        actor,
        conversationId: input.conversationId,
        question: text,
        screenContext: screen,
        snapshot,
        captureSessionId: input.captureSessionId,
        requestedUnitId: input.requestedUnitId,
        requestedSiteId: input.requestedSiteId,
        charge: input.charge,
      });
    }

    if (
      mode === 'PROFILE' ||
      primaryIntent === 'declare_farm_profile' ||
      primaryIntent === 'update_farm_profile' ||
      primaryIntent === 'onboarding_conversation' ||
      primaryIntent === 'update_household_profile'
    ) {
      if (!isAllowedIntent(primaryIntent)) {
        return {
          core: {
            kind: 'BLOCKED',
            blockedReason: 'FARM_PROFILE_UNAVAILABLE',
            policyVersion: 'profile.fallback.v1',
            answer: {
              text: 'Mình chưa hỗ trợ khai báo hay cập nhật hồ sơ vườn qua trò chuyện ở phiên bản này. Bạn có thể khai báo trong mục Hồ sơ sản xuất nhé.',
              citations: [],
              answerKind: 'FALLBACK',
            },
          },
          modelVersion: 'policy.v1',
          promptVersion: 'assistant-profile.v1',
          kbVersion: 'none',
        };
      }
      return this.captureFlow(input, snapshot);
    }

    if (isAllowedIntent(primaryIntent)) {
      return this.captureFlow(input, snapshot);
    }

    if (mode === 'LOG' && captureItems.length > 0) {
      return this.captureFlow(input, snapshot);
    }

    if (mode === 'ASK' || primaryIntent === 'ask_question' || hasAskItem) {
      return this.answerInSession(input.session, input.followUp, {
        onPartial: input.onPartial,
        actor,
        conversationId: input.conversationId,
        question: text,
        screenContext: screen,
        snapshot,
        captureSessionId: input.captureSessionId,
        requestedUnitId: input.requestedUnitId,
        requestedSiteId: input.requestedSiteId,
        charge: input.charge,
      });
    }

    return clarifyPicker();
  }

  /** Null when there is nothing to propose; the caller answers instead. */
  private async planFlow(input: RouteInput): Promise<RoutedAnswer | null> {
    const { actor, text, snapshot, screenContext: screen } = input;
    const proposal = await this.carePlanning.proposePlan({
      householdId: actor.householdId,
      text,
      speciesLabel: screen?.speciesId,
      unitId: input.requestedUnitId,
      context: snapshot,
    });
    if (
      proposal.available &&
      proposal.draft &&
      proposal.draft.drafts.length > 0
    ) {
      const session = await this.capture.createProposalSession(actor, {
        conversationId: input.conversationId,
        context: {
          farmId: screen?.farmId,
          siteId: screen?.siteId,
          unitId: screen?.unitId,
          screen: screen?.screen,
        },
        drafts: proposal.draft.drafts,
        question:
          proposal.proposal?.summary ??
          'Bạn xác nhận lưu đề xuất kế hoạch chăm sóc này?',
      });
      const summary =
        proposal.proposal?.summary ??
        'Đã tạo đề xuất kế hoạch chăm sóc để bạn xem lại và xác nhận.';
      if (session.state === 'CONFIRMING' && session.drafts.length > 0) {
        return {
          core: {
            kind: 'PROPOSAL',
            policyVersion: 'care.proposal.v1',
            captureSessionId: session.sessionId,
            draftVersion: session.draftVersion,
            answer: {
              text: withTasksSummary(summary, proposal.proposal?.tasks),
              citations: [],
              answerKind: 'ESCALATE',
            },
          },
          modelVersion: 'policy.v1',
          promptVersion: 'assistant-care-plan.v1',
          kbVersion: 'none',
        };
      }
      return {
        core: {
          kind: 'CLARIFY',
          policyVersion: 'care.proposal.v1',
          captureSessionId: session.sessionId,
          draftVersion: session.draftVersion,
          clarification: {
            question:
              session.assistantQuestion ??
              'Bạn bổ sung thêm thông tin cho đề xuất kế hoạch nhé.',
            options: session.options,
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-care-plan.v1',
        kbVersion: 'none',
      };
    }
    return null;
  }

  private async captureFlow(
    input: {
      actor: AuthenticatedActor;
      conversationId: string;
      text: string;
      modality: MessageModality;
      extraction: IntentExtractionResult;
      screenContext?: AssistantScreenContext;
      captureSessionId?: string;
      planned?: PlannedTurn;
    },
    _snapshot: unknown,
    existingSessionId?: string,
  ): Promise<CaptureFlowResult> {
    const screen = input.screenContext;
    const continuation =
      existingSessionId ??
      (
        await this.capture.findContinuableSession(
          input.actor,
          input.conversationId,
          input.captureSessionId,
        )
      )?.sessionId;
    const sessionId =
      continuation ??
      (
        await this.capture.createSession(
          input.actor,
          {
            farmId: screen?.farmId,
            siteId: screen?.siteId,
            unitId: screen?.unitId,
            screen: screen?.screen,
          },
          { conversationId: input.conversationId },
        )
      ).sessionId;
    const modality: 'TEXT' | 'VOICE' | 'CHIP' =
      input.modality === 'VOICE'
        ? 'VOICE'
        : input.modality === 'CHIP'
          ? 'CHIP'
          : 'TEXT';
    const result = await this.capture
      .submitTurn(
        input.actor,
        sessionId,
        { text: input.text, modality },
        {
          preExtracted: input.extraction,
          ...(input.planned ? { planned: input.planned } : {}),
          skipUserTurn: true,
          auditVersions: {
            policyVersion: ASSISTANT_POLICY_VERSION,
            promptVersion: 'assistant-capture.v1',
            kbVersion: 'none',
            modelVersion: input.extraction.modelVersion,
          },
        },
      )
      .catch((error: unknown) => {
        if (error instanceof DomainError && error.code === 'AI_DAILY_LIMIT') {
          return null;
        }
        throw error;
      });
    if (!result) {
      return {
        core: {
          kind: 'ANSWER',
          policyVersion: ASSISTANT_POLICY_VERSION,
          answer: {
            text: AI_DAILY_LIMIT_ANSWER,
            citations: [],
            answerKind: 'FALLBACK',
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-ai-daily-limit.v1',
        kbVersion: 'none',
      };
    }
    const work = (Array.isArray(result.drafts) ? result.drafts : []).map(
      (item) => asRecord(item),
    );
    const intents = work
      .map((item) => String(asRecord(item.payload).intent ?? ''))
      .filter(Boolean);
    const told = (result as Partial<PlannedSession>).planned;
    const about = {
      ...(intents[0] ? { intent: intents[0], intents } : {}),
      ...(told
        ? {
            planned: {
              ...told,
              complete: work.every(
                ({ missingRequired }) =>
                  !Array.isArray(missingRequired) ||
                  missingRequired.length === 0,
              ),
            },
          }
        : {}),
    };
    if (result.state === 'DISCARDED') {
      return {
        core: {
          kind: 'BLOCKED',
          blockedReason: result.discardReason ?? 'CAPTURE_SESSION_DISCARDED',
          policyVersion: 'safety.not-available.v1',
          answer: {
            text:
              result.assistantQuestion ??
              'Yêu cầu này cần kiểm tra an toàn trước khi lưu; mình chưa lưu gì.',
            citations: [],
            answerKind: 'REFUSED',
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'capture-policy.v1',
        kbVersion: 'none',
        ...about,
      };
    }
    if (result.drafts.length > 0 && result.state === 'CONFIRMING') {
      return {
        core: {
          kind: 'PROPOSAL',
          policyVersion: ASSISTANT_POLICY_VERSION,
          captureSessionId: result.sessionId,
          draftVersion: result.draftVersion,
          answer: {
            text:
              result.assistantQuestion ??
              'Đã tạo đề xuất, vui lòng xem lại và xác nhận lưu.',
            citations: [],
            answerKind: 'ESCALATE',
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-capture.v1',
        kbVersion: 'none',
        ...about,
      };
    }
    if (result.drafts.length > 0) {
      return {
        core: {
          kind: 'CLARIFY',
          policyVersion: ASSISTANT_POLICY_VERSION,
          captureSessionId: result.sessionId,
          draftVersion: result.draftVersion,
          clarification: {
            question:
              result.assistantQuestion ??
              'Bạn bổ sung thêm thông tin còn thiếu cho bản nháp nhé.',
            options: result.options,
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-capture.v1',
        kbVersion: 'none',
        ...about,
      };
    }
    return {
      core: {
        kind: 'CLARIFY',
        policyVersion: ASSISTANT_POLICY_VERSION,
        clarification: {
          question:
            result.assistantQuestion ??
            'Mình chưa rõ bạn muốn ghi việc gì. Bạn kể lại giúp mình, ví dụ "Vừa tưới cải ngọt" hoặc "Sáng nay cho gà ăn".',
          options: result.options,
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-capture.v1',
      kbVersion: 'none',
      ...about,
    };
  }

  private pendingUseNow({ messages }: SessionContext): UseNowState | null {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message?.role !== 'ASSISTANT') continue;
      const metadata = asRecord(message.metadata);
      const state = asRecord(metadata.useNow);
      if (
        typeof state.originalQuestion === 'string' &&
        typeof state.pendingQuestion === 'number'
      ) {
        return {
          originalQuestion: state.originalQuestion,
          pendingQuestion: state.pendingQuestion,
          answers: Array.isArray(state.answers)
            ? state.answers.map((answer) => String(answer))
            : [],
        };
      }
      return null;
    }
    return null;
  }

  private async advanceUseNow(input: {
    actor: AuthenticatedActor;
    conversationId: string;
    text: string;
    state: UseNowState;
    snapshot: ContextSnapshot;
    screenContext?: AssistantScreenContext;
    captureSessionId?: string;
    requestedUnitId?: string;
    requestedSiteId?: string;
    charge?: TurnCharge;
  }): Promise<{
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
    useNowState?: UseNowState;
  }> {
    const answers = [...input.state.answers, input.text.trim()];
    const questionLimit = Math.min(
      HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.q_max,
      HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.questions.length,
    );
    const nextQuestion = input.state.pendingQuestion + 1;
    if (nextQuestion < questionLimit) {
      return {
        core: {
          kind: 'CLARIFY',
          policyVersion: ASSISTANT_POLICY_VERSION,
          clarification: {
            question:
              HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.questions[nextQuestion] ?? '',
            options: USE_NOW_SKIP_OPTIONS,
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-use-now.v1',
        kbVersion: 'none',
        useNowState: {
          originalQuestion: input.state.originalQuestion,
          answers,
          pendingQuestion: nextQuestion,
        },
      };
    }
    return this.answerWithUseNowContext({
      actor: input.actor,
      conversationId: input.conversationId,
      originalQuestion: input.state.originalQuestion,
      answers,
      snapshot: input.snapshot,
      screenContext: input.screenContext,
      captureSessionId: input.captureSessionId,
      requestedUnitId: input.requestedUnitId,
      requestedSiteId: input.requestedSiteId,
      charge: input.charge,
    });
  }

  private async answerWithUseNowContext(input: {
    actor: AuthenticatedActor;
    conversationId: string;
    originalQuestion: string;
    answers: string[];
    snapshot: ContextSnapshot;
    screenContext?: AssistantScreenContext;
    captureSessionId?: string;
    requestedUnitId?: string;
    requestedSiteId?: string;
    charge?: TurnCharge;
  }): Promise<{
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
    useNowState?: UseNowState;
  }> {
    const question =
      input.answers.length > 0
        ? `${input.originalQuestion}\nNgữ cảnh từ người dùng: ${input.answers.join('; ')}`
        : input.originalQuestion;
    const routed = await this.advisoryWithDraftReminder({
      actor: input.actor,
      conversationId: input.conversationId,
      question,
      screenContext: input.screenContext,
      snapshot: input.snapshot,
      captureSessionId: input.captureSessionId,
      requestedUnitId: input.requestedUnitId,
      requestedSiteId: input.requestedSiteId,
      charge: input.charge,
    });
    if (routed.core.answer?.quota) return routed;
    if (
      routed.core.kind === 'ANSWER' &&
      routed.core.answer?.answerKind === 'GROUNDED'
    ) {
      routed.core.answer = {
        ...routed.core.answer,
        text: `${routed.core.answer.text}\n\nBạn kể đang trồng hoặc nuôi gì để mình tư vấn sát hơn nhé.`,
      };
    }
    return routed;
  }

  /**
   * Answers with what the conversation is already about; asks for the one
   * missing piece when the session does not say it.
   */
  private async answerInSession(
    session: SessionContext,
    followUp: ResolvedFollowUp | null,
    input: AdvisoryRequest,
  ): Promise<{
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
    followUp?: FollowUpState;
  }> {
    if (!followUp) return this.advisoryWithDraftReminder(input);
    if (followUp.missing === 'PHOTO_RESULT') {
      return followUpClarify(PHOTO_RESULT_MISSING_QUESTION);
    }
    if (followUp.missing) {
      return followUpClarify(TOPIC_QUESTION, [], {
        question: followUp.question,
        awaiting: 'TOPIC',
      });
    }
    const { question, caseId, crop } = followUp;
    const state: FollowUpState = {
      question,
      ...(caseId ? { caseId } : {}),
      ...(crop !== undefined ? { crop } : {}),
    };
    const photo = session.diagnoses.find((item) => item.caseId === caseId);
    if (!photo?.label) {
      return {
        ...(await this.advisoryWithDraftReminder({ ...input, question })),
        followUp: state,
      };
    }
    const { focus, needsSpecies, domain } = await this.sessionContext.focus(
      photo,
      followUp,
    );
    // A refusal does not depend on the crop, so do not ask for it first.
    if (needsSpecies && !isPrescriptionRequest(question)) {
      const labels = input.snapshot.units
        .filter(
          (unit) =>
            unit.status === 'ACTIVE' &&
            unit.speciesId?.startsWith(`${domain}_`),
        )
        .map((unit) => unit.speciesLabel);
      const kind = domain === 'CROP' ? 'cây' : 'con';
      return followUpClarify(
        `Ảnh vừa chẩn đoán là ${photo.label} (độ tin cậy ${Math.round((photo.confidence ?? 0) * 100)}%). Đây là ${kind} gì để mình hướng dẫn cho đúng?`,
        [
          ...[...new Set(labels)]
            .slice(0, 3)
            .map((label) => ({ value: `species:${label}`, label })),
          { value: 'species:unknown', label: `Chưa rõ ${kind} gì` },
        ],
        { ...state, awaiting: 'CROP' },
      );
    }
    return {
      ...(await this.advisoryWithDraftReminder({
        ...input,
        question,
        diagnosis: focus,
      })),
      followUp: state,
    };
  }

  private async advisoryWithDraftReminder(input: AdvisoryRequest): Promise<{
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
  }> {
    const open = input.skipDraftReminder
      ? null
      : await this.capture.findContinuableSession(
          input.actor,
          input.conversationId,
          input.captureSessionId,
          { includeDraftEntityTypes: true },
        );
    let answer: AdvisoryAnswer;
    try {
      answer = await this.advisory.generateAnswer(input.actor, {
        question: input.question,
        conversationId: input.conversationId,
        speciesId: input.screenContext?.speciesId,
        screen: input.screenContext?.screen,
        unitId: input.requestedUnitId,
        siteId: input.requestedSiteId,
        contextSnapshot: input.snapshot,
        onPartial: input.onPartial,
        charge: input.charge,
        ...(input.weather === true ? { weather: true } : {}),
        ...(input.skipWeatherDetection === true
          ? { skipWeatherDetection: true }
          : {}),
        ...(input.diagnosis
          ? { diagnosis: input.diagnosis }
          : {
              focusKnowledgeItemIds: await this.sessionContext.knowledgeNamedIn(
                input.question,
              ),
            }),
      });
    } catch (error) {
      if (error instanceof DomainError && error.code === 'AI_DAILY_LIMIT') {
        return {
          core: {
            kind: 'ANSWER',
            policyVersion: ASSISTANT_POLICY_VERSION,
            answer: {
              text: AI_DAILY_LIMIT_ANSWER,
              citations: [],
              answerKind: 'FALLBACK',
            },
          },
          modelVersion: 'policy.v1',
          promptVersion: 'assistant-ai-daily-limit.v1',
          kbVersion: 'none',
        };
      }
      throw error;
    }
    return this.appendOpenDraftReminder(
      this.advisoryCore(answer, ASSISTANT_POLICY_VERSION),
      open,
      { groundedOnly: true },
    );
  }

  private appendOpenDraftReminder<
    T extends {
      core: CoreAnswer;
      modelVersion: string;
      promptVersion: string;
      kbVersion: string;
    },
  >(
    routed: T,
    open: { draftEntityTypes?: string[] } | null,
    options?: { groundedOnly?: boolean },
  ): T {
    if (!open || routed.core.kind !== 'ANSWER' || !routed.core.answer) {
      return routed;
    }
    if (options?.groundedOnly && routed.core.answer.answerKind !== 'GROUNDED') {
      return routed;
    }
    routed.core.answer = {
      ...routed.core.answer,
      text: `${routed.core.answer.text}\n\n${openDraftReminder(open)}`,
    };
    return routed;
  }

  private advisoryCore(
    answer: AdvisoryAnswer,
    policyVersion: string,
  ): {
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
  } {
    if (answer.answerKind === 'REFUSED') {
      return {
        core: {
          kind: 'BLOCKED',
          blockedReason: 'POLICY_REFUSED',
          policyVersion,
          answer: {
            text: answer.text,
            citations: answer.citations,
            answerKind: 'REFUSED',
            modelVersion: answer.modelVersion,
            promptVersion: answer.promptVersion,
            kbVersion: answer.kbVersion,
            ...(answer.quota ? { quota: answer.quota } : {}),
          },
        },
        modelVersion: answer.modelVersion,
        promptVersion: answer.promptVersion,
        kbVersion: answer.kbVersion,
      };
    }
    return {
      core: {
        kind: 'ANSWER',
        policyVersion,
        answer: {
          text: answer.text,
          citations: answer.citations,
          answerKind: answer.answerKind as AssistantAnswerKind,
          modelVersion: answer.modelVersion,
          promptVersion: answer.promptVersion,
          kbVersion: answer.kbVersion,
          ...(answer.quota ? { quota: answer.quota } : {}),
        },
      },
      modelVersion: answer.modelVersion,
      promptVersion: answer.promptVersion,
      kbVersion: answer.kbVersion,
    };
  }
}
