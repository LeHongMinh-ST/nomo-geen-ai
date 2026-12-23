import { Inject, Injectable, Optional } from '@nestjs/common';
import type { AnswerKind, MessageModality } from '@prisma/client';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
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
  hasQuestionCue,
  normalizeText,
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
import type {
  IntentExtractionPort,
  IntentExtractionResult,
  ToolPlannerPort,
} from '../../ai-gateway/domain/ai.ports.js';
import {
  INTENT_EXTRACTION_PORT,
  TOOL_PLANNER_PORT,
} from '../../ai-gateway/domain/ai.tokens.js';
import type { IntentMode } from '../../ai-gateway/domain/intent.js';
import { CaptureService } from '../../capture/application/capture.service.js';
import { isCorrection } from '../../capture/application/drafting/capture-support.js';
import { hasUnsavedInputApplication } from '../../capture/application/unsaved-application.js';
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
import {
  ASSISTANT_POLICY_VERSION,
  type AssistantAnswer,
  type AssistantAnswerKind,
  type AssistantResponse,
  type AssistantScreenContext,
  type SendAssistantMessageInput,
} from '../domain/assistant.types.js';
import {
  ASSISTANT_TOOLS_VERSION,
  applyCorrections,
  type ReadCall,
} from '../domain/assistant-tools.js';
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
import {
  type AdvisoryRequest,
  answerHouseholdDataQuestion,
  askExtraction,
  askWhichUnit,
  asRecord,
  type CoreAnswer,
  followUpClarify,
  gardenCheckClarify,
  isUniqueViolation,
  isUseNowSkipReply,
  mentionsSpecies,
  modeForIntent,
  namesUnit,
  type RoutedAnswer,
  type RouteInput,
  resolveExtractionMode,
  resolveModality,
  selectPrimaryIntent,
  stripUseNowTrigger,
  withTasksSummary,
} from './assistant-reply-support.js';
import { isPlanRateLimited } from './authorize-call.js';
import { ContextBuilder } from './context-builder.service.js';
import {
  askWhatToFix,
  draftOnScreen,
  lastReply,
  runDraftCommand,
  systemAnswer,
} from './draft-command.js';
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
import { isUnsupportedRequest, planTurn, type TurnPlan } from './plan-turn.js';
import { answerScheduleQuestion } from './schedule-question.js';
import { SessionContextService } from './session-context.service.js';

type AnswerKindEnum = AnswerKind;

const CAPTURE_MODE_AUTO_CONFIDENCE = 0.85;
const CAPTURE_MODE_ASK_CONFIDENCE = 0.6;
const MIXED_CHOICE_QUESTION =
  'Mình thấy bạn vừa muốn ghi nhận vừa có câu hỏi. Bạn muốn mình trả lời câu hỏi hay ghi nhận việc này trước?';
const OPEN_DRAFT_REMINDER =
  'Bạn còn bản nháp hồ sơ chưa lưu — nói tiếp để mình hoàn tất nhé.';
const OPEN_DRAFT_GENERIC_REMINDER =
  'Bạn còn bản nháp chưa lưu — nói tiếp để mình hoàn tất nhé.';
const TOPIC_QUESTION =
  'Bạn đang hỏi về bệnh hay vấn đề gì, trên cây/con nào? Bạn có thể nói tên, mô tả dấu hiệu hoặc gửi ảnh.';
const PHOTO_RESULT_MISSING_QUESTION =
  'Ảnh bạn gửi chưa có kết quả chẩn đoán nên mình chưa biết đó là bệnh gì. Bạn chờ có kết quả hoặc chụp lại ảnh rõ hơn rồi hỏi tiếp nhé.';
const ASK_OFFICER =
  'Bạn mang nhãn sản phẩm, ngày dùng và tên cây/con tới cán bộ khuyến nông hoặc trạm bảo vệ thực vật ở xã. Trong lúc chờ, bạn chưa nên thu hoạch hay sử dụng.';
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
const NOT_DONE_ANSWER =
  'Việc này chưa làm nên mình chưa ghi. Làm xong bạn nói mình ghi nhé.';
const UNSAVED_SPRAY_NOTE = 'Lưu lần phun này xong mình mới tính được ngày hái.';
const UNSUPPORTED_ANSWER =
  'Mình chưa làm được việc đó. Bạn có thể hỏi kiến thức, xem lịch hoặc kể việc chăm sóc để mình tạo bản nháp trước khi lưu.';
const RATE_LIMITED_ANSWER =
  'Bạn đã gửi nhiều câu trong thời gian ngắn. Mình tạm nghỉ một lát, bạn vui lòng thử lại sau nhé.';
const PLAN_FALLBACK_CODES: Record<string, true> = {
  AI_CAPABILITY_UNSUPPORTED: true,
  AI_TIMEOUT: true,
  AI_PROVIDER_UNAVAILABLE: true,
  AI_PROVIDER_FAILED: true,
  AI_RATE_LIMITED: true,
  AI_INVALID_OUTPUT: true,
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

interface PlannedTurnResult {
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
  primaryIntent: string;
  primaryMode: IntentMode;
  extraMetadata: Record<string, unknown>;
}

@Injectable()
export class AssistantService {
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
    private readonly planner?: ToolPlannerPort,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async sendMessage(
    actor: AuthenticatedActor,
    input: SendAssistantMessageInput,
    onPartial?: (text: string) => void,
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
      const replay = await this.replayIfPresent(
        conversation.id,
        input.clientMessageId,
      );
      if (replay) return replay;
    }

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

    const checkKind = gardenCheckKind(text);
    const gardenCheck: GardenCheckState | null =
      resumeGardenCheck(session, snapshot, text, choiceValue) ??
      (checkKind ? { kind: checkKind, question: text } : null);

    // Read without the model: it is instant and never mistaken for new work.
    const currentDraft = draftOnScreen(session);
    const draft = input.choice ? null : currentDraft;
    const command =
      draft && draftCommand(text, draft.awaitingFix ? 'PROPOSAL' : draft.kind);
    const fixing =
      draft?.awaitingFix && !command && !hasQuestionCue(text)
        ? await this.capture.findContinuableSession(
            actor,
            conversation.id,
            draft.captureSessionId,
          )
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
    const talk = input.choice ? null : smallTalk(text);
    const schedule = input.choice
      ? null
      : answerScheduleQuestion(text, snapshot, toVietnamDateString());
    let openCapture: {
      sessionId: string;
      draftEntityTypes?: string[];
      draftFields?: string[];
      pendingSlot?: string;
    } | null = null;
    if (
      draft &&
      !input.choice &&
      !talk &&
      !schedule &&
      (isSoftDeferReplyText(text) ||
        isReviewReplyText(text) ||
        (!hasQuestionCue(text) && text.trim().split(/\s+/).length <= 14))
    ) {
      openCapture = await this.capture.findContinuableSession(
        actor,
        conversation.id,
        draft.captureSessionId,
        {
          includeDraftEntityTypes: true,
          includeDraftFields: true,
          includePendingSlot: true,
        },
      );
    }
    const pendingSlot = openCapture?.pendingSlot;
    const tellsScale =
      openCapture !== null &&
      (await this.capture.tellsPlantingScale(
        actor,
        openCapture.sessionId,
        text,
      ));
    const directCapture = Boolean(
      tellsScale ||
        (openCapture &&
          pendingSlot &&
          !input.choice &&
          !talk &&
          !schedule &&
          (isSoftDeferReplyText(text) ||
            isReviewReplyText(text) ||
            (GARDEN_PENDING_FIELDS[pendingSlot] &&
              !hasQuestionCue(text) &&
              text.trim().split(/\s+/).length <= 14))),
    );

    if (asksForPrescription(text)) {
      primaryMode = 'SAFETY_CHECK';
      core = {
        kind: 'BLOCKED',
        blockedReason: 'PRESCRIPTION_NOT_ALLOWED',
        policyVersion: 'safety.prescription.v1',
        answer: {
          text: 'Mình không kê liều, phác đồ hay hướng dẫn sử dụng thuốc/hóa chất ngoài danh mục đã duyệt. Hãy hỏi cán bộ khuyến nông hoặc đọc kỹ nhãn sản phẩm đã được duyệt.',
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
      });
      core = routed.core;
      modelVersion = routed.modelVersion;
      promptVersion = routed.promptVersion;
      kbVersion = routed.kbVersion;
      // Kept so "Ghi nhận sản phẩm" still knows the sentence and the crop.
      extraMetadata = { gardenCheck: routed.gardenCheck ?? gardenCheck };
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
        (await this.findPreviousUserText(conversation.id)) ??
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
        (await this.findPreviousUserText(conversation.id)) ?? text;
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
      const profileEditPrompt =
        /^(?:(?:toi|minh|em)\s+)?(?:muon\s+)?(?:sua|cap nhat|doi|thay doi)\s+thong tin\s+ca nhan[.!?]*$/.test(
          normalizeText(text),
        );
      const pendingReply = resolvePendingReply(session, text);
      // Search starts while the model is still reading the question.
      if (hasQuestionCue(text)) this.advisory.prepare(text);
      const turnRequestId = uuidv7();
      const planOutcome =
        !profileEditPrompt && !pendingReply
          ? await this.tryPlanTurn({
              actor,
              conversationId: conversation.id,
              text,
              modality,
              snapshot,
              session,
              openCapture,
              draftSessionId: draft?.captureSessionId,
              screenContext: input.screenContext,
              captureSessionId: input.captureSessionId,
              requestedUnitId: built.requestedUnitId,
              requestedSiteId: built.requestedSiteId,
              householdName: household.displayName,
              requestId: turnRequestId,
              onPartial,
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
        let extraction: IntentExtractionResult = pendingReply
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
          core.kind === 'PROPOSAL' &&
          core.captureSessionId === draft.captureSessionId &&
          core.draftVersion === draft.draftVersion &&
          (draft.awaitingFix || isCorrection(text))
        ) {
          core = askWhatToFix(draft.captureSessionId, draft.draftVersion);
          extraMetadata = { awaitingFix: true };
        }
      }
    }

    const answerText =
      core.answer?.text ??
      core.clarification?.question ??
      (core.kind === 'BLOCKED' ? core.blockedReason : text) ??
      text;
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
        const replay = await this.replayIfPresent(
          conversation.id,
          input.clientMessageId,
        );
        if (replay) return replay;
      }
      throw error;
    }
  }

  /** Answers from the household's own records; asks only for what is missing. */
  private planMetaFor(
    plan: TurnPlan | null,
    extraGuards: string[] = [],
  ): Record<string, unknown> {
    if (!plan) {
      return {
        version: ASSISTANT_TOOLS_VERSION,
        calls: [],
        corrections: [],
        guards: extraGuards,
      };
    }
    return {
      ...plan.planMeta,
      version: plan.planMeta.version,
      guards: [...new Set([...plan.planMeta.guards, ...extraGuards])],
    };
  }

  private unsupportedResult(
    extraGuards: string[] = ['NOT_ALLOWED'],
  ): PlannedTurnResult {
    return {
      core: {
        kind: 'BLOCKED',
        blockedReason: 'UNSUPPORTED',
        policyVersion: ASSISTANT_POLICY_VERSION,
        answer: {
          text: UNSUPPORTED_ANSWER,
          citations: [],
          answerKind: 'REFUSED',
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-plan.v1',
      kbVersion: 'none',
      primaryIntent: 'unsupported',
      primaryMode: 'ASK',
      extraMetadata: {
        plan: {
          version: ASSISTANT_TOOLS_VERSION,
          calls: [],
          corrections: [],
          guards: extraGuards,
        },
      },
    };
  }

  private async executePlanRead(
    read: ReadCall,
    plan: TurnPlan,
    input: {
      actor: AuthenticatedActor;
      conversationId: string;
      snapshot: ContextSnapshot;
      screenContext?: AssistantScreenContext;
      captureSessionId?: string;
      requestedUnitId?: string;
      requestedSiteId?: string;
      onPartial?: (text: string) => void;
    },
  ): Promise<CoreAnswer> {
    const { actor, snapshot } = input;
    // The clause the model chose is the read's own question; the whole
    // transcript may contain another action in the same turn.
    const readText =
      applyCorrections(read.heard, read.corrections) || read.understood;
    switch (read.tool) {
      case 'read_garden': {
        const answer = answerHouseholdDataQuestion(readText, snapshot);
        if (answer) return answer.core;
        return this.policyAnswer(
          'Mình chưa có thông tin đó trong hồ sơ vườn. Bạn nói để mình bổ sung nhé.',
          'FALLBACK',
        ).core;
      }
      case 'read_schedule': {
        const dayText =
          typeof read.args.dayText === 'string' ? read.args.dayText.trim() : '';
        const schedule =
          answerScheduleQuestion(
            dayText ? `${dayText} ${readText}` : readText,
            snapshot,
            toVietnamDateString(),
          ) ??
          (dayText
            ? answerScheduleQuestion(dayText, snapshot, toVietnamDateString())
            : null);
        if (!schedule) {
          return this.policyAnswer(
            'Bạn muốn xem lịch ngày nào? Bạn nói ví dụ "hôm nay" hoặc "tuần sau".',
            'FALLBACK',
          ).core;
        }
        return {
          kind: 'ANSWER',
          policyVersion: ASSISTANT_POLICY_VERSION,
          answer: {
            text: schedule.text,
            citations: schedule.planIds.map((id) => ({
              source: 'care_plan',
              type: 'CARE_PLAN',
              id,
            })),
            answerKind: 'GROUNDED',
          },
        };
      }
      case 'search_knowledge': {
        const question =
          typeof read.args.question === 'string' && read.args.question.trim()
            ? read.args.question.trim()
            : readText;
        if (asksForPrescription(question)) {
          return {
            kind: 'BLOCKED',
            blockedReason: 'PRESCRIPTION_NOT_ALLOWED',
            policyVersion: 'safety.prescription.v1',
            answer: {
              text: 'Mình không kê liều, phác đồ hay hướng dẫn sử dụng thuốc/hóa chất ngoài danh mục đã duyệt. Hãy hỏi cán bộ khuyến nông hoặc đọc kỹ nhãn sản phẩm đã được duyệt.',
              citations: [],
              answerKind: 'REFUSED',
            },
          };
        }
        const routed = await this.advisoryWithDraftReminder({
          actor,
          conversationId: input.conversationId,
          question,
          screenContext: input.screenContext,
          snapshot,
          captureSessionId: input.captureSessionId,
          requestedUnitId: input.requestedUnitId,
          requestedSiteId: input.requestedSiteId,
          onPartial: input.onPartial,
        });
        return routed.core;
      }
      case 'check_harvest_safety': {
        const unitId = plan.unit?.id ?? input.requestedUnitId;
        if (
          plan.extraction.items.some(
            (item) =>
              item.intent === 'record_input_application' &&
              (!item.unitId || !unitId || item.unitId === unitId),
          )
        ) {
          return this.policyAnswer(UNSAVED_SPRAY_ANSWER, 'FALLBACK').core;
        }
        const routed = await this.harvestSafetyResult(
          actor,
          readText,
          unitId,
          input.requestedSiteId,
        );
        return routed.core;
      }
      case 'check_product': {
        const unit = plan.unit
          ? snapshot.units.find(
              (item) => item.id === plan.unit?.id && item.status === 'ACTIVE',
            )
          : undefined;
        if (!unit) {
          return this.policyAnswer(
            'Bạn muốn kiểm tra sản phẩm cho luống nào? Bạn nói tên luống giúp mình.',
            'FALLBACK',
          ).core;
        }
        const label = unitLabel(snapshot, unit);
        const product = productNamedIn(readText);
        if (!product) {
          return {
            kind: 'CLARIFY',
            policyVersion: ASSISTANT_POLICY_VERSION,
            clarification: {
              question:
                'Bạn đang dùng loại phân hay sản phẩm nào? Bạn đọc tên in trên bao bì giúp mình.',
              options: [],
            },
          };
        }
        const review = await this.safety.reviewProduct({
          householdId: actor.householdId,
          unitId: unit.id,
          unitLabel: label,
          productText: product,
        });
        if (review) {
          return this.policyAnswer(review.text, 'GROUNDED', review).core;
        }
        return {
          kind: 'CLARIFY',
          policyVersion: ASSISTANT_POLICY_VERSION,
          clarification: {
            question: `Mình chưa có "${product}" trong danh mục đã duyệt. Bạn đọc lại đúng tên in trên bao bì giúp mình nhé.`,
            options: [],
          },
        };
      }
      default:
        return this.policyAnswer(
          'Mình chưa hiểu ý bạn. Bạn nói lại giúp mình nhé.',
          'FALLBACK',
        ).core;
    }
  }

  private async tryPlanTurn(input: {
    actor: AuthenticatedActor;
    conversationId: string;
    text: string;
    modality: MessageModality;
    snapshot: ContextSnapshot;
    session: SessionContext;
    openCapture: {
      sessionId: string;
      draftEntityTypes?: string[];
      draftFields?: string[];
      pendingSlot?: string;
    } | null;
    draftSessionId?: string;
    screenContext?: AssistantScreenContext;
    captureSessionId?: string;
    requestedUnitId?: string;
    requestedSiteId?: string;
    householdName?: string;
    requestId: string;
    onPartial?: (text: string) => void;
  }): Promise<PlannedTurnResult | null> {
    if (
      this.prisma &&
      (await isPlanRateLimited(this.prisma, input.actor.householdId))
    ) {
      return {
        core: {
          kind: 'ANSWER',
          policyVersion: ASSISTANT_POLICY_VERSION,
          answer: {
            text: RATE_LIMITED_ANSWER,
            citations: [],
            answerKind: 'FALLBACK',
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-rate-limit.v1',
        kbVersion: 'none',
        primaryIntent: 'rate_limited',
        primaryMode: 'ASK',
        extraMetadata: {
          plan: this.planMetaFor(null, ['RATE_LIMITED']),
        },
      };
    }
    if (!this.planner) return null;
    if (this.planner.isConfigured?.() === false) return null;
    if (isUnsupportedRequest(input.text)) {
      return this.unsupportedResult();
    }
    let plan: TurnPlan;
    try {
      plan = await planTurn({
        planner: this.planner,
        transcript: input.text,
        modality: input.modality as 'TEXT' | 'VOICE' | 'CHIP',
        snapshot: input.snapshot,
        session: input.session,
        draft: input.openCapture
          ? {
              entityTypes: input.openCapture.draftEntityTypes,
              fields: input.openCapture.draftFields,
              pendingSlot: input.openCapture.pendingSlot,
            }
          : null,
        auditContext: {
          requestId: input.requestId,
          householdId: input.actor.householdId,
          conversationId: input.conversationId,
          policyVersion: ASSISTANT_POLICY_VERSION,
          kbVersion: 'none',
        },
        householdName: input.householdName,
        today: toVietnamDateString(),
      });
    } catch (error) {
      const code = error instanceof DomainError ? error.code : '';
      if (PLAN_FALLBACK_CODES[code]) return null;
      return {
        core: {
          kind: 'BLOCKED',
          blockedReason: 'GUARDRAIL_ERROR',
          policyVersion: ASSISTANT_POLICY_VERSION,
          answer: {
            text: 'Mình chưa làm được việc này lúc này. Bạn thử lại sau nhé.',
            citations: [],
            answerKind: 'REFUSED',
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-plan.v1',
        kbVersion: 'none',
        primaryIntent: 'blocked',
        primaryMode: 'ASK',
        extraMetadata: {
          plan: this.planMetaFor(null, ['NOT_ALLOWED']),
        },
      };
    }
    const understanding =
      plan.corrections.length > 0 || plan.unit?.source === 'CONTEXT'
        ? {
            heard: input.text,
            understood: plan.understoodText,
            corrections: plan.corrections,
            ...(plan.unit
              ? {
                  unit: {
                    label: plan.unit.label,
                    source: plan.unit.source,
                  },
                }
              : {}),
          }
        : undefined;
    const baseExtra: Record<string, unknown> = {
      ...(understanding ? { understanding } : {}),
      ...(plan.unit
        ? {
            focus: {
              unitId: plan.unit.id,
              at: new Date().toISOString(),
            },
          }
        : {}),
    };
    if (plan.blockedReason === 'PRESCRIPTION') {
      return {
        core: {
          kind: 'BLOCKED',
          blockedReason: 'PRESCRIPTION_NOT_ALLOWED',
          policyVersion: 'safety.prescription.v1',
          answer: {
            text: 'Mình không kê liều, phác đồ hay hướng dẫn sử dụng thuốc/hóa chất ngoài danh mục đã duyệt. Hãy hỏi cán bộ khuyến nông hoặc đọc kỹ nhãn sản phẩm đã được duyệt.',
            citations: [],
            answerKind: 'REFUSED',
          },
        },
        modelVersion: plan.modelVersion,
        promptVersion: plan.planMeta.promptVersion,
        kbVersion: 'none',
        primaryIntent: 'safety_check',
        primaryMode: 'SAFETY_CHECK',
        extraMetadata: {
          ...baseExtra,
          plan: this.planMetaFor(plan, ['PRESCRIPTION']),
        },
      };
    }
    if (plan.ask === 'UNSUPPORTED') {
      return {
        ...this.unsupportedResult(['NOT_ALLOWED']),
        modelVersion: plan.modelVersion,
        promptVersion: plan.planMeta.promptVersion,
        extraMetadata: {
          ...baseExtra,
          plan: this.planMetaFor(plan, ['NOT_ALLOWED']),
        },
      };
    }
    if (plan.ask === 'NOT_DONE_YET') {
      return {
        core: {
          kind: 'ANSWER',
          policyVersion: ASSISTANT_POLICY_VERSION,
          answer: {
            text: NOT_DONE_ANSWER,
            citations: [],
            answerKind: 'FALLBACK',
          },
        },
        modelVersion: plan.modelVersion,
        promptVersion: 'assistant-not-done.v1',
        kbVersion: 'none',
        primaryIntent: 'not_done',
        primaryMode: 'ASK',
        extraMetadata: {
          ...baseExtra,
          plan: this.planMetaFor(plan, ['NOT_DONE_YET']),
        },
      };
    }
    if (plan.needsUnitChoice) {
      return {
        core: {
          kind: 'CLARIFY',
          policyVersion: ASSISTANT_POLICY_VERSION,
          clarification: {
            question:
              'Bạn nói việc này cho luống, ao hay chuồng nào? Bạn chọn hoặc nói tên giúp mình.',
            options: plan.unitChoices,
          },
        },
        modelVersion: plan.modelVersion,
        promptVersion: 'assistant-plan-unit.v1',
        kbVersion: 'none',
        primaryIntent: 'ask_question',
        primaryMode: 'ASK',
        extraMetadata: {
          ...baseExtra,
          plan: this.planMetaFor(plan, ['UNKNOWN_UNIT']),
        },
      };
    }

    const harvestCheckRequested = plan.reads.some(
      (read) => read.tool === 'check_harvest_safety',
    );
    let unsavedSpray = false;
    if (harvestCheckRequested) {
      const harvestUnitId = plan.unit?.id;
      const sameTurnInput = plan.extraction.items.some(
        (item) =>
          item.intent === 'record_input_application' &&
          (!item.unitId || !harvestUnitId || item.unitId === harvestUnitId),
      );
      let openInput = false;
      if (!sameTurnInput && input.draftSessionId) {
        try {
          const openDraft = await this.capture.findContinuableSession(
            input.actor,
            input.conversationId,
            input.draftSessionId,
            { includeDraftIntentSummary: true },
          );
          openInput = Boolean(
            openDraft?.draftIntents?.includes('record_input_application') &&
              (!openDraft.draftUnitIds?.length ||
                !harvestUnitId ||
                openDraft.draftUnitIds.includes(harvestUnitId)),
          );
        } catch {
          // A missing draft cannot hide a spray record; the read still runs.
        }
      }
      if (sameTurnInput || openInput) {
        unsavedSpray = true;
        plan.reads = plan.reads.filter(
          (read) => read.tool !== 'check_harvest_safety',
        );
        plan.audit = plan.audit.map((entry) =>
          entry.tool === 'check_harvest_safety' && entry.status === 'OK'
            ? { ...entry, status: 'DROPPED', reason: 'UNSAVED_SPRAY' }
            : entry,
        );
        plan.planMeta.calls = plan.planMeta.calls.map((entry) =>
          entry.tool === 'check_harvest_safety' && entry.status === 'OK'
            ? { ...entry, status: 'DROPPED', reason: 'UNSAVED_SPRAY' }
            : entry,
        );
        if (!plan.guardReasons.includes('UNSAVED_SPRAY')) {
          plan.guardReasons.push('UNSAVED_SPRAY');
        }
        if (!plan.planMeta.guards.includes('UNSAVED_SPRAY')) {
          plan.planMeta.guards.push('UNSAVED_SPRAY');
        }
      }
    }

    const capturedItems = plan.extraction.items.filter((item) =>
      isAllowedIntent(item.intent),
    );
    if (unsavedSpray && plan.reads.length === 0 && capturedItems.length === 0) {
      return {
        core: {
          kind: 'ANSWER',
          policyVersion: ASSISTANT_POLICY_VERSION,
          answer: {
            text: UNSAVED_SPRAY_ANSWER,
            citations: [],
            answerKind: 'FALLBACK',
          },
        },
        modelVersion: plan.modelVersion,
        promptVersion: plan.planMeta.promptVersion,
        kbVersion: 'none',
        primaryIntent: 'safety_check',
        primaryMode: 'SAFETY_CHECK',
        extraMetadata: {
          ...baseExtra,
          plan: this.planMetaFor(plan, ['UNSAVED_SPRAY']),
        },
      };
    }

    const hasWork = plan.reads.length > 0 || capturedItems.length > 0;
    if (!hasWork) {
      const picker = this.clarifyPicker();
      return {
        core: picker.core,
        modelVersion: plan.modelVersion,
        promptVersion: plan.planMeta.promptVersion,
        kbVersion: 'none',
        primaryIntent: 'uncertain',
        primaryMode: 'UNCERTAIN',
        extraMetadata: {
          ...baseExtra,
          plan: this.planMetaFor(plan),
        },
      };
    }

    const readResults = await Promise.all(
      plan.reads.map(async (read) => {
        try {
          return {
            core: await this.executePlanRead(read, plan, {
              actor: input.actor,
              conversationId: input.conversationId,
              snapshot: input.snapshot,
              screenContext: input.screenContext,
              captureSessionId: input.captureSessionId,
              requestedUnitId: input.requestedUnitId,
              requestedSiteId: input.requestedSiteId,
              onPartial: input.onPartial,
            }),
          };
        } catch {
          return { error: true as const };
        }
      }),
    );
    const readAnswers = readResults
      .map((result) => result.core?.answer)
      .filter((answer): answer is AssistantAnswer => Boolean(answer));
    const readClarifications = readResults
      .map((result) => result.core?.clarification)
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    const readErrors = readResults.filter((result) => 'error' in result).length;
    let readCore: CoreAnswer | undefined;
    if (readAnswers.length > 0 || readErrors > 0) {
      const textParts = readAnswers.map((answer) => answer.text);
      if (readErrors > 0) {
        textParts.push(
          'Mình chưa trả lời được một phần câu hỏi. Bạn thử hỏi lại phần đó nhé.',
        );
      }
      const answerKind: AssistantAnswerKind =
        readErrors > 0 ||
        readAnswers.some((answer) => answer.answerKind === 'FALLBACK')
          ? 'FALLBACK'
          : readAnswers.some((answer) => answer.answerKind === 'REFUSED')
            ? 'REFUSED'
            : 'GROUNDED';
      readCore = {
        kind: 'ANSWER',
        policyVersion: ASSISTANT_POLICY_VERSION,
        answer: {
          text: textParts.join('\n\n'),
          citations: readAnswers.flatMap((answer) => answer.citations),
          answerKind,
          ...(readAnswers[0]?.modelVersion
            ? { modelVersion: readAnswers[0].modelVersion }
            : {}),
          ...(readAnswers[0]?.promptVersion
            ? { promptVersion: readAnswers[0].promptVersion }
            : {}),
        },
      };
    }
    if (readClarifications.length > 0) {
      if (!readCore) {
        readCore = {
          kind: 'CLARIFY',
          policyVersion: ASSISTANT_POLICY_VERSION,
          clarification: readClarifications[0],
        };
      } else {
        readCore.clarification = readClarifications[0];
        readCore.kind = 'CLARIFY';
      }
    }

    let proposeCore: CoreAnswer | undefined;
    let proposeMeta = {
      modelVersion: plan.modelVersion,
      promptVersion: 'assistant-plan.v1',
      kbVersion: 'none',
    };
    let proposeFailed = false;
    if (capturedItems.length > 0) {
      try {
        if (
          capturedItems.length === 1 &&
          capturedItems[0]?.intent === 'request_care_plan'
        ) {
          const routed = await this.planFlow({
            actor: input.actor,
            conversationId: input.conversationId,
            text: plan.understoodText,
            modality: input.modality,
            snapshot: input.snapshot,
            extraction: plan.extraction,
            primaryIntent: 'request_care_plan',
            session: input.session,
            followUp: null,
            screenContext: input.screenContext,
            captureSessionId: input.captureSessionId,
            requestedUnitId: input.requestedUnitId,
            requestedSiteId: input.requestedSiteId,
          });
          if (routed) {
            proposeCore = routed.core;
            proposeMeta = {
              modelVersion: routed.modelVersion,
              promptVersion: routed.promptVersion,
              kbVersion: routed.kbVersion,
            };
          } else {
            proposeFailed = true;
          }
        } else {
          const routed = await this.captureFlow(
            {
              actor: input.actor,
              conversationId: input.conversationId,
              text: plan.understoodText,
              modality: input.modality,
              extraction: plan.extraction,
              screenContext: input.screenContext,
              captureSessionId: input.captureSessionId,
            },
            input.snapshot,
          );
          proposeCore = routed.core;
          proposeMeta = {
            modelVersion: routed.modelVersion,
            promptVersion: routed.promptVersion,
            kbVersion: routed.kbVersion,
          };
        }
      } catch {
        proposeFailed = true;
      }
    }

    let core: CoreAnswer;
    if (proposeCore && readCore) {
      const answer = readCore.answer ?? proposeCore.answer;
      core = {
        ...proposeCore,
        ...(answer ? { answer } : {}),
        ...(readCore.answer ? { readAnswer: readCore.answer } : {}),
        ...(readCore.clarification && !proposeCore.clarification
          ? { clarification: readCore.clarification }
          : {}),
      };
    } else if (proposeCore) {
      core = proposeCore;
    } else if (readCore) {
      core = readCore;
      if (proposeFailed) {
        const note = 'Mình chưa làm được phần ghi nhận này. Bạn thử lại nhé.';
        core = {
          ...core,
          answer: core.answer
            ? { ...core.answer, text: `${core.answer.text}\n\n${note}` }
            : core.answer,
          ...(core.kind === 'CLARIFY' && !core.answer
            ? {
                clarification: {
                  question:
                    `${core.clarification?.question ?? ''} ${note}`.trim(),
                  options: core.clarification?.options ?? [],
                },
              }
            : {}),
        };
      }
    } else if (proposeFailed) {
      core = this.policyAnswer(
        'Mình chưa làm được phần ghi nhận này. Bạn thử lại nhé.',
        'FALLBACK',
      ).core;
    } else {
      core = this.clarifyPicker().core;
    }

    if (unsavedSpray) {
      if (core.answer) {
        core.answer = {
          ...core.answer,
          text: `${core.answer.text}\n\n${UNSAVED_SPRAY_NOTE}`,
        };
      } else if (core.clarification) {
        core.clarification = {
          ...core.clarification,
          question: `${core.clarification.question} ${UNSAVED_SPRAY_NOTE}`,
        };
      }
    }
    const planMeta = this.planMetaFor(
      plan,
      unsavedSpray ? ['UNSAVED_SPRAY'] : [],
    );
    const extraMetadata = {
      ...baseExtra,
      plan: planMeta,
    };
    const primaryIntent =
      capturedItems[0]?.intent ?? plan.reads[0]?.tool ?? 'ask_question';
    const primaryMode: IntentMode =
      capturedItems.length > 0
        ? plan.extraction.mode
        : plan.reads.some((read) => read.tool === 'read_schedule')
          ? 'ASK'
          : 'ASK';
    return {
      core,
      modelVersion:
        proposeCore !== undefined
          ? proposeMeta.modelVersion
          : plan.modelVersion,
      promptVersion:
        proposeCore !== undefined
          ? proposeMeta.promptVersion
          : plan.planMeta.promptVersion,
      kbVersion: proposeCore !== undefined ? proposeMeta.kbVersion : 'none',
      primaryIntent,
      primaryMode,
      extraMetadata,
    };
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
        : this.policyAnswer(NO_UNIT_YET, 'FALLBACK');
    }
    const label = unitLabel(snapshot, unit);
    if (check.kind === 'STANDARDS') {
      const review = await this.safety.reviewStandards({
        householdId: input.actor.householdId,
        accountId: input.actor.accountId,
        unitId: unit.id,
        unitLabel: label,
      });
      return this.policyAnswer(review.text, 'GROUNDED', review);
    }
    const product = check.product ?? productNamedIn(check.question);
    if (!product) {
      return gardenCheckClarify(
        'Bạn đang dùng loại phân hay sản phẩm nào? Bạn đọc tên in trên bao bì giúp mình.',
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
    if (review) return this.policyAnswer(review.text, 'GROUNDED', review);
    const advice = await this.advisoryWithDraftReminder({
      actor: input.actor,
      conversationId: input.conversationId,
      question: `Dùng ${product} cho ${unit.speciesLabel} có phù hợp không, cần lưu ý gì?`,
      screenContext: input.screenContext,
      snapshot,
      captureSessionId: input.captureSessionId,
      requestedUnitId: unit.id,
    });
    const unknown = `Mình chưa có "${product}" trong danh mục đã duyệt nên chưa kết luận được là hợp với ${label} hay không.`;
    if (advice.core.answer?.answerKind !== 'GROUNDED') {
      return this.policyAnswer(
        `${unknown} Bạn xem nhãn có ghi dùng cho ${unit.speciesLabel} không, hoặc hỏi cán bộ khuyến nông.`,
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
    });
    const answer = advice.core.answer;
    if (advice.core.kind !== 'ANSWER' || !answer) return advice;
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
        ...this.policyAnswer(UNSAVED_SPRAY_ANSWER, 'FALLBACK'),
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
              'Theo dữ liệu đã duyệt, chưa thể xác nhận an toàn cho thu hoạch.',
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
            text: 'Mình chưa có đủ dữ liệu đã duyệt để kết luận thời điểm thu hoạch. Hãy kiểm tra sản phẩm/ngày phun đã ghi hoặc hỏi cán bộ khuyến nông.',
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
            'Mình chưa có sản phẩm và thời gian cách ly đã duyệt cho lần phun/bón này. Bạn bổ sung sản phẩm và ngày đã phun giúp mình nhé?',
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

  private policyAnswer(
    text: string,
    answerKind: AssistantAnswerKind,
    source?: { citations: unknown[]; policyVersion: string },
  ): RoutedAnswer {
    return {
      core: {
        kind: 'ANSWER',
        policyVersion: source?.policyVersion ?? ASSISTANT_POLICY_VERSION,
        answer: { text, citations: source?.citations ?? [], answerKind },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-garden-check.v1',
      kbVersion: source ? `safety:${source.policyVersion}` : 'none',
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
        return this.policyAnswer(UNSAVED_SPRAY_ANSWER, 'FALLBACK');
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
      return this.clarifyPicker();
    }
    if (captureMode && confidence < CAPTURE_MODE_ASK_CONFIDENCE) {
      return this.clarifyPicker();
    }
    if (captureMode && confidence < CAPTURE_MODE_AUTO_CONFIDENCE) {
      return this.clarifyPicker();
    }
    if (captureMode && captureItems.length > 0 && hasAskItem) {
      return this.mixedChoicePicker();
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
              text: 'Mình chưa hỗ trợ khai báo/cập nhật hồ sơ vườn qua trợ lý ở phiên bản này. Bạn có thể dùng mẫu hồ sơ vườn khi được bật.',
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
      });
    }

    return this.clarifyPicker();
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
              'Bạn bổ sung thêm thông tin cho đề xuất kế hoạch nhé?',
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

  private clarifyPicker(): {
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
  } {
    return {
      core: {
        kind: 'CLARIFY',
        policyVersion: ASSISTANT_POLICY_VERSION,
        clarification: {
          question:
            'Bạn muốn hỏi thông tin hay ghi nhận việc chăm sóc cây trồng, vật nuôi?',
          options: [
            { value: 'ask_question', label: 'Hỏi thông tin' },
            { value: 'capture', label: 'Ghi nhận việc chăm sóc' },
          ],
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-clarify.v1',
      kbVersion: 'none',
    };
  }

  private mixedChoicePicker(): {
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
  } {
    return {
      core: {
        kind: 'CLARIFY',
        policyVersion: ASSISTANT_POLICY_VERSION,
        clarification: {
          question: MIXED_CHOICE_QUESTION,
          options: [
            { value: 'ask_question', label: 'Trả lời câu hỏi' },
            { value: 'capture', label: 'Ghi nhận việc này' },
          ],
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-clarify.v1',
      kbVersion: 'none',
    };
  }

  private async findPreviousUserText(
    conversationId: string,
  ): Promise<string | undefined> {
    const messages = await this.repo.listMessages(conversationId);
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (
        message &&
        message.role === 'USER' &&
        typeof message.content === 'string' &&
        message.content.trim() &&
        smallTalk(message.content) !== 'REPEAT'
      ) {
        return message.content.trim();
      }
    }
    return undefined;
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
    },
    _snapshot: unknown,
    existingSessionId?: string,
  ): Promise<{
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
    intent?: string;
  }> {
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
    const result = await this.capture.submitTurn(
      input.actor,
      sessionId,
      { text: input.text, modality },
      {
        preExtracted: input.extraction,
        skipUserTurn: true,
        auditVersions: {
          policyVersion: ASSISTANT_POLICY_VERSION,
          promptVersion: 'assistant-capture.v1',
          kbVersion: 'none',
          modelVersion: input.extraction.modelVersion,
        },
      },
    );
    const draftIntent = (Array.isArray(result.drafts) ? result.drafts : [])
      .map((item) =>
        String(
          (item as { payload?: Record<string, unknown> } | undefined)?.payload
            ?.intent ?? '',
        ),
      )
      .find(Boolean);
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
        ...(draftIntent ? { intent: draftIntent } : {}),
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
        ...(draftIntent ? { intent: draftIntent } : {}),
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
        ...(draftIntent ? { intent: draftIntent } : {}),
      };
    }
    return {
      core: {
        kind: 'CLARIFY',
        policyVersion: ASSISTANT_POLICY_VERSION,
        clarification: {
          question:
            result.assistantQuestion ??
            'Mình chưa xác định được việc bạn muốn ghi nhận. Bạn muốn trồng cây hay ghi chăm sóc?',
          options: result.options,
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-capture.v1',
      kbVersion: 'none',
      ...(draftIntent ? { intent: draftIntent } : {}),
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
    });
    if (
      routed.core.kind === 'ANSWER' &&
      routed.core.answer?.answerKind === 'GROUNDED'
    ) {
      routed.core.answer = {
        ...routed.core.answer,
        text: `${routed.core.answer.text}\n\nBạn có thể khai báo hồ sơ để mình lưu ngữ cảnh này và tư vấn sát hơn nhé.`,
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
    const open = await this.capture.findContinuableSession(
      input.actor,
      input.conversationId,
      input.captureSessionId,
      { includeDraftEntityTypes: true },
    );
    const answer = await this.advisory.generateAnswer(input.actor, {
      question: input.question,
      conversationId: input.conversationId,
      speciesId: input.screenContext?.speciesId,
      screen: input.screenContext?.screen,
      unitId: input.requestedUnitId,
      siteId: input.requestedSiteId,
      contextSnapshot: input.snapshot,
      onPartial: input.onPartial,
      ...(input.diagnosis
        ? { diagnosis: input.diagnosis }
        : {
            focusKnowledgeItemIds: await this.sessionContext.knowledgeNamedIn(
              input.question,
            ),
          }),
    });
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
    const isProfileDraft =
      open.draftEntityTypes?.some(
        (entityType) =>
          entityType === 'HOUSEHOLD_PROFILE' || entityType === 'FARM_PROFILE',
      ) ?? false;
    const reminder = isProfileDraft
      ? OPEN_DRAFT_REMINDER
      : OPEN_DRAFT_GENERIC_REMINDER;
    routed.core.answer = {
      ...routed.core.answer,
      text: `${routed.core.answer.text}\n\n${reminder}`,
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
        },
      },
      modelVersion: answer.modelVersion,
      promptVersion: answer.promptVersion,
      kbVersion: answer.kbVersion,
    };
  }

  private async replayIfPresent(
    conversationId: string,
    clientMessageId: string,
  ): Promise<AssistantResponse | null> {
    const userMessage = await this.repo.findMessageByClientMessageId(
      conversationId,
      clientMessageId,
    );
    if (!userMessage) return null;
    const assistantMessage = await this.repo.findAssistantReply(
      conversationId,
      userMessage.id,
    );
    if (!assistantMessage) return null;
    const metadata = asRecord(assistantMessage.metadata);
    const stored = asRecord(
      metadata.assistantResponse,
    ) as Partial<AssistantResponse>;
    if (!stored.kind) {
      return {
        kind: 'ANSWER',
        conversationId,
        messageId: assistantMessage.id,
        ...(assistantMessage.answerLogId
          ? { answerId: assistantMessage.answerLogId }
          : {}),
        answer: {
          text: assistantMessage.content,
          citations: Array.isArray(assistantMessage.citations)
            ? assistantMessage.citations
            : [],
          answerKind: 'FALLBACK',
        },
      };
    }
    return {
      ...(stored as AssistantResponse),
      conversationId,
      messageId: assistantMessage.id,
      ...(assistantMessage.answerLogId
        ? { answerId: assistantMessage.answerLogId }
        : {}),
    };
  }
}
