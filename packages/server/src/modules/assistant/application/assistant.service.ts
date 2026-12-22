import { Inject, Injectable } from '@nestjs/common';
import type { AnswerKind, MessageModality } from '@prisma/client';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import {
  HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES,
  householdGoalLabel,
  sensitiveGroupLabel,
} from '../../../shared/household/household-profile.js';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
} from '../../../shared/safety/safety-text.js';
import {
  hasQuestionCue,
  normalizeText,
} from '../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../shared/text/unit-match.js';
import { displayDate } from '../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import {
  type AdvisoryAnswer,
  AdvisoryService,
  type DiagnosisFocus,
} from '../../advisory/application/advisory.service.js';
import {
  ADVISORY_REPOSITORY,
  type AdvisoryRepository,
} from '../../advisory/domain/advisory.repository.js';
import type {
  IntentExtractionPort,
  IntentExtractionResult,
} from '../../ai-gateway/domain/ai.ports.js';
import { INTENT_EXTRACTION_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import {
  type IntentMode,
  isCanonicalIntent,
  isIntentMode,
} from '../../ai-gateway/domain/intent.js';
import { CaptureService } from '../../capture/application/capture.service.js';
import { isAllowedIntent } from '../../capture/domain/draft-validator.js';
import { SPECIES_SEED } from '../../knowledge/domain/species-catalog.js';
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
  asksForPrescription,
  asksHowToPlant,
  type GardenCheckState,
  gardenCheckKind,
  lastGardenCheck,
  productNamedIn,
  resumeGardenCheck,
  unitAskedAbout,
  unitLabel,
} from '../domain/garden-check.js';
import { ContextBuilder } from './context-builder.service.js';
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
  ) {}

  async sendMessage(
    actor: AuthenticatedActor,
    input: SendAssistantMessageInput,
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
        const extraction = await this.ai.extract(sourceText, {
          householdId: actor.householdId,
          conversationId: conversation.id,
          policyVersion: ASSISTANT_POLICY_VERSION,
          kbVersion: 'none',
        });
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
    } else {
      const profileEditPrompt =
        /^(?:(?:toi|minh|em)\s+)?(?:muon\s+)?(?:sua|cap nhat|doi|thay doi)\s+thong tin\s+ca nhan[.!?]*$/.test(
          normalizeText(text),
        );
      const pendingReply = resolvePendingReply(session, text);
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
          : await this.ai.extract(
              text,
              {
                householdId: actor.householdId,
                conversationId: conversation.id,
                policyVersion: ASSISTANT_POLICY_VERSION,
                kbVersion: 'none',
              },
              sessionTurns(session),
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
              question: HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.questions[0] ?? '',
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
      const { unit, choices } = unitAskedAbout(
        snapshot,
        text,
        input.requestedUnitId,
      );
      if (!unit && !input.requestedSiteId && choices.length > 1) {
        return askWhichUnit({ kind: 'HARVEST', question: text }, choices);
      }
      const evaluation = await this.safety.evaluatePreHarvest({
        householdId: actor.householdId,
        question: text,
        unitId: unit?.id ?? input.requestedUnitId,
        siteId: input.requestedSiteId,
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
              {
                value: 'ask_safety',
                label: 'Hỏi cán bộ khuyến nông',
              },
            ],
          },
        },
        modelVersion: 'policy.v1',
        promptVersion: 'assistant-safety.v1',
        kbVersion: `safety:${policyVersion}`,
      };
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
            'Bạn muốn hỏi thông tin về cây trồng hay ghi nhận việc chăm sóc?',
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
        message.content.trim()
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

function answerHouseholdDataQuestion(
  text: string,
  snapshot: ContextSnapshot,
): {
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
} | null {
  const normalized = normalizeText(text);
  if (
    /\b(?:xu ly|the nao|lam sao|nhu the nao|nen|bi sau|bi benh|bi chua|phong tru|tri benh|cham soc|bon phan|thu hoach)\b/.test(
      normalized,
    )
  ) {
    return null;
  }
  const household = snapshot.household;
  const farm = snapshot.farm;
  const isAreaQuestion =
    /\b(?:dien tich (?:cua )?(?:vuon|ho so|manh vuon|khu vuon|(?:toi|minh|ho))(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la )?(?:gi|bao nhieu(?: m2|m²|met vuong)?)|(?:vuon|khu vuon|manh vuon)(?: nha)? (?:toi|minh|em)(?: rong| co dien tich)? (?:la )?bao nhieu(?: m2|m²|met vuong)?|bao nhieu (?:m2|m²|met vuong)(?![a-z0-9])|rong bao nhieu(?: m2|m²| met vuong)?)\b/.test(
      normalized,
    );
  const isGroupQuestion =
    /\b((?:nha )?(?:toi|minh) co (?:tre|tre nho|tre em|con nho|nguoi cao tuoi|ong ba|phu nu mang thai|ba bau|ai can chu y)|co (?:tre nho|nguoi cao tuoi|phu nu mang thai) khong|nhom can chu y(?: cua (?:toi|ho|gia dinh))?|nhom nao can chu y)\b/.test(
      normalized,
    );
  const isGoalQuestion =
    /\b(?:muc tieu(?: hien tai)?(?: cua)? (?:toi|minh|ho|gia dinh|san xuat)(?: hien tai)? (?:la|gom) (?:gi|nhung gi)|toi dang theo duoi muc tieu (?:gi|nao))\b/.test(
      normalized,
    );
  const isCropQuestion =
    /\b(?:(?:toi|minh|nha toi|vuon (?:nha )?toi) (?:dang )?(?:trong|nuoi) (?:gi|nhung gi|con gi|loai gi|nhung loai gi)|(?:cay trong|vat nuoi) cua (?:toi|minh|ho) (?:la|gom|co) (?:gi|nhung gi|nhung loai gi|loai gi|con gi)|don vi san xuat(?: cua (?:toi|minh|ho))? (?:la|gom|co) (?:gi|nhung gi|nhung loai gi))\b/.test(
      normalized,
    );
  const isLocationQuestion =
    /\b((?:toi|minh|nha toi) o (?:dau|tinh nao|xa nao|thanh pho nao)|dia ban(?: cua)? (?:toi|ho|gia dinh)|vi tri(?: cua)? (?:toi|ho|vuon)|dia chi(?: cua)? (?:toi|ho|gia dinh))\b/.test(
      normalized,
    );
  const isFarmNameQuestion =
    /\bten (?:vuon|khu vuon|manh vuon|ho so vuon)(?: cua (?:toi|minh|ho))? (?:la )?(?:gi|ten la gi|la gi)\b|\bvuon (?:nha )?(?:toi|minh) ten (?:la )?gi\b/.test(
      normalized,
    );
  const isHouseholdNameQuestion =
    /\bten (?:ho|gia dinh|nguoi dung)(?: cua (?:toi|ho|gia dinh))? (?:la )?gi\b|\btoi ten (?:la )?gi\b|\bho ten (?:cua )?toi (?:la )?gi\b/.test(
      normalized,
    );
  const isSoilQuestion =
    /\b(?:(?:loai dat|chat dat|dat trong|dat) (?:cua )?(?:vuon|ho so|(?:toi|minh|ho))(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la|thuoc) (?:loai )?(?:dat )?(?:gi|nao)|vuon(?: nha)? (?:toi|minh)(?: dang)? (?:trong(?: tren)? |la )?(?:loai )?dat (?:gi|nao))\b/.test(
      normalized,
    );
  const isWaterQuestion =
    /\b(?:nguon nuoc(?: tuoi)?(?: cua)? (?:vuon|ho so|(?:toi|minh|ho))(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la|lay tu|den tu) (?:dau|gi|nao)|nuoc tuoi (?:cua )?(?:vuon|toi|minh|ho)(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la|lay tu|den tu) (?:gi|nao|dau)|vuon(?: nha)? (?:toi|minh)(?: dang)? (?:lay nuoc|tuoi nuoc|dung nguon nuoc)(?: tu)? (?:dau|gi|nao))\b/.test(
      normalized,
    );
  const isFarmPurposeQuestion =
    /\b(?:muc dich (?:san xuat|trong trot|trong rau|canh tac)?(?: cua)? (?:vuon|ho so|(?:toi|minh|ho))(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la|dung de|de) (?:gi|nao)|vuon(?: nha)? (?:toi|minh)(?: dang)? (?:trong|canh tac) (?:de )?lam gi)\b/.test(
      normalized,
    );
  if (
    !isAreaQuestion &&
    !isGroupQuestion &&
    !isGoalQuestion &&
    !isCropQuestion &&
    !isLocationQuestion &&
    !isFarmNameQuestion &&
    !isHouseholdNameQuestion &&
    !isSoilQuestion &&
    !isWaterQuestion &&
    !isFarmPurposeQuestion
  ) {
    return null;
  }
  const fallback = (field: string) => ({
    core: {
      kind: 'ANSWER' as const,
      policyVersion: ASSISTANT_POLICY_VERSION,
      answer: {
        text: `Mình chưa có thông tin ${field} trong hồ sơ hộ. Bạn có thể nói để mình bổ sung trước khi cần dùng nhé.`,
        citations: [],
        answerKind: 'FALLBACK' as const,
      },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-household-data.v1',
    kbVersion: 'household:profile',
  });
  const grounded = (
    message: string,
    fields: string[],
  ): {
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
  } => ({
    core: {
      kind: 'ANSWER',
      policyVersion: ASSISTANT_POLICY_VERSION,
      answer: {
        text: message,
        citations: [
          {
            source: 'household_profile',
            type: 'HOUSEHOLD',
            id: household.householdId,
            fields,
          },
        ],
        answerKind: 'GROUNDED',
      },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-household-data.v1',
    kbVersion: 'household:profile',
  });
  if (isAreaQuestion) {
    const area = snapshot.farm?.areaM2;
    if (typeof area !== 'number') return fallback('diện tích vườn');
    return grounded(`Theo hồ sơ vườn, diện tích là ${area} m².`, [
      'farm.areaM2',
    ]);
  }
  if (isGroupQuestion) {
    const groups = household.sensitiveGroups;
    if (!Array.isArray(groups) || groups.length === 0) {
      return fallback('nhóm người cần chú ý');
    }
    return grounded(
      `Hồ sơ hộ ghi nhận nhóm cần chú ý: ${groups.map((group) => sensitiveGroupLabel(String(group)).toLowerCase()).join(', ')}.`,
      ['household.sensitiveGroups'],
    );
  }
  if (isGoalQuestion) {
    const goals = household.goals;
    if (!Array.isArray(goals) || goals.length === 0)
      return fallback('mục tiêu sản xuất');
    return grounded(
      `Mục tiêu hiện tại của hộ: ${goals.map((goal) => householdGoalLabel(String(goal)).toLowerCase()).join(', ')}.`,
      ['household.goals'],
    );
  }
  if (isCropQuestion) {
    if (snapshot.units.length === 0)
      return fallback('cây trồng/vật nuôi đang sản xuất');
    return grounded(
      `Hồ sơ đang ghi nhận: ${snapshot.units.map((unit) => unit.speciesLabel).join(', ')}.`,
      ['units'],
    );
  }
  if (isLocationQuestion) {
    if (!household.provinceCode || !household.communeCode) {
      return fallback('địa bàn');
    }
    return grounded(
      `Hồ sơ hộ đang ghi nhận địa bàn mã ${household.communeCode}, ${household.provinceCode}.`,
      ['household.provinceCode', 'household.communeCode'],
    );
  }
  if (isFarmNameQuestion) {
    if (!farm?.displayName) return fallback('tên vườn');
    return grounded(`Tên vườn trong hồ sơ là ${farm.displayName}.`, [
      'farm.displayName',
    ]);
  }
  if (isHouseholdNameQuestion) {
    if (!household.displayName) return fallback('tên hộ');
    return grounded(`Hồ sơ hộ ghi nhận tên là ${household.displayName}.`, [
      'household.displayName',
    ]);
  }
  if (isSoilQuestion) {
    if (!farm?.soilType) return fallback('loại đất vườn');
    return grounded(`Theo hồ sơ vườn, loại đất là ${farm.soilType}.`, [
      'farm.soilType',
    ]);
  }
  if (isWaterQuestion) {
    if (!farm?.waterSource) return fallback('nguồn nước vườn');
    return grounded(`Theo hồ sơ vườn, nguồn nước là ${farm.waterSource}.`, [
      'farm.waterSource',
    ]);
  }
  if (isFarmPurposeQuestion) {
    if (!farm?.purpose) return fallback('mục đích sản xuất của vườn');
    return grounded(`Theo hồ sơ vườn, mục đích sản xuất là ${farm.purpose}.`, [
      'farm.purpose',
    ]);
  }
  return null;
}

interface RouteInput {
  actor: AuthenticatedActor;
  conversationId: string;
  text: string;
  modality: MessageModality;
  snapshot: ContextSnapshot;
  extraction: IntentExtractionResult;
  primaryIntent: string;
  screenContext?: AssistantScreenContext;
  captureSessionId?: string;
  requestedUnitId?: string;
  requestedSiteId?: string;
  session: SessionContext;
  followUp: ResolvedFollowUp | null;
}

interface RoutedAnswer {
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
  followUp?: FollowUpState;
  gardenCheck?: GardenCheckState;
}

function gardenCheckClarify(
  question: string,
  options: Array<{ value: string; label: string }>,
  gardenCheck: GardenCheckState,
): RoutedAnswer {
  return { ...followUpClarify(question, options), gardenCheck };
}

function askWhichUnit(
  check: GardenCheckState,
  choices: Array<{ value: string; label: string }>,
): RoutedAnswer {
  return gardenCheckClarify('Bạn đang hỏi cho cây hay con nào?', choices, {
    ...check,
    awaiting: 'UNIT',
  });
}

/** The only crop is used for harvest questions, but not for "trồng" another. */
function namesUnit(text: string, unit: { speciesLabel: string }): boolean {
  return Boolean(
    matchCareUnitByText(
      [{ speciesLabel: unit.speciesLabel, site: { name: '' } }],
      text,
    ),
  );
}

interface AdvisoryRequest {
  actor: AuthenticatedActor;
  conversationId: string;
  question: string;
  diagnosis?: DiagnosisFocus;
  screenContext?: AssistantScreenContext;
  snapshot: ContextSnapshot;
  captureSessionId?: string;
  requestedUnitId?: string;
  requestedSiteId?: string;
}

function askExtraction(
  text: string,
  promptVersion: string,
): IntentExtractionResult {
  return {
    mode: 'ASK',
    confidence: 1,
    items: [
      {
        intent: 'ask_question',
        slots: { rawText: text },
        confidence: 1,
        rawQuote: text,
      },
    ],
    modelVersion: 'policy.v1',
    promptVersion,
  };
}

function followUpClarify(
  question: string,
  options: Array<{ value: string; label: string }> = [],
  followUp?: FollowUpState,
) {
  return {
    core: {
      kind: 'CLARIFY' as const,
      policyVersion: ASSISTANT_POLICY_VERSION,
      clarification: { question, options },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-follow-up.v1',
    kbVersion: 'none',
    ...(followUp ? { followUp } : {}),
  };
}

interface CoreAnswer {
  kind: AssistantResponse['kind'];
  policyVersion: string;
  answer?: AssistantAnswer;
  clarification?: AssistantResponse['clarification'];
  captureSessionId?: string;
  draftVersion?: number;
  blockedReason?: string;
}

function stripUseNowTrigger(text: string): {
  triggered: boolean;
  question: string;
} {
  if (!/^dung ngay\b/.test(normalizeText(text))) {
    return { triggered: false, question: text };
  }
  const stripped = text.replace(/^\s*\S+\s+\S+\s*[:\-–]?\s*/u, '').trim();
  return { triggered: true, question: stripped || text };
}

function isUseNowSkipReply(text: string): boolean {
  return /\b(tra loi luon|bo qua|de sau|khong biet|chua biet|khong ro|chua ro)\b/.test(
    normalizeText(text),
  );
}

function mentionsSpecies(text: string): boolean {
  const normalized = normalizeText(text);
  return SPECIES_SEED.some((species) =>
    [species.name, ...species.aliases].some((label) => {
      const needle = normalizeText(label);
      return (
        needle.length > 0 &&
        new RegExp(
          `(?:^|[^a-z0-9])${escapeRegExp(needle)}(?:$|[^a-z0-9])`,
        ).test(normalized)
      );
    }),
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveModality(input: SendAssistantMessageInput): MessageModality {
  if (input.modality === 'VOICE') return 'VOICE';
  if (input.modality === 'CHIP') return 'CHIP';
  if (input.modality === 'TEXT') return 'TEXT';
  return input.transcript && !input.text ? 'VOICE' : 'TEXT';
}

function selectPrimaryIntent(extraction: IntentExtractionResult): string {
  const canon = extraction.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => isCanonicalIntent(item.intent))
    .sort(
      (left, right) =>
        right.item.confidence - left.item.confidence ||
        left.index - right.index,
    );
  return canon[0]?.item.intent ?? 'uncertain';
}

function modeForIntent(intent: string): IntentMode {
  if (intent === 'safety_check') return 'SAFETY_CHECK';
  if (intent === 'request_care_plan') return 'PLAN';
  if (intent === 'ask_question') return 'ASK';
  if (
    intent === 'declare_farm_profile' ||
    intent === 'update_farm_profile' ||
    intent === 'update_production_unit' ||
    intent === 'onboarding_conversation' ||
    intent === 'update_household_profile'
  ) {
    return 'PROFILE';
  }
  if (isAllowedIntent(intent)) return 'LOG';
  return 'UNCERTAIN';
}

function resolveExtractionMode(
  extraction: IntentExtractionResult,
  primaryIntent: string,
): IntentMode {
  if (isIntentMode(extraction.mode)) return extraction.mode;
  return modeForIntent(primaryIntent);
}

function withTasksSummary(
  summary: string,
  tasks: Array<{ title: string; dueDate?: string; stage?: string }> = [],
): string {
  const stages = new Map<string, string[]>();
  for (const task of tasks) {
    const stage = task.stage ?? 'Việc cần làm';
    const when = task.dueDate
      ? `${displayDate(task.dueDate).slice(0, 5)} `
      : '';
    stages.set(stage, [...(stages.get(stage) ?? []), `${when}${task.title}`]);
  }
  const lines = [...stages].map(
    ([stage, titles]) => `• ${stage}: ${titles.join('; ')}.`,
  );
  return [summary, ...lines].join('\n');
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
