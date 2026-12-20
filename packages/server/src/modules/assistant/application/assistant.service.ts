import { Inject, Injectable } from '@nestjs/common';
import type { AnswerKind, MessageModality } from '@prisma/client';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
} from '../../../shared/utils/safety-text.js';
import { normalizeText } from '../../../shared/utils/text.util.js';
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
} from '../../ai-gateway/domain/ai.ports.js';
import { INTENT_EXTRACTION_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import { isCanonicalIntent } from '../../ai-gateway/domain/intent.js';
import { CaptureService } from '../../capture/application/capture.service.js';
import { isAllowedIntent } from '../../capture/domain/draft-validator.js';
import type { SendAssistantMessageDto } from '../api/assistant.dto.js';
import {
  ASSISTANT_POLICY_VERSION,
  type AssistantAnswer,
  type AssistantAnswerKind,
  type AssistantResponse,
} from '../domain/assistant.types.js';
import {
  CARE_PLANNING_PORT,
  type CarePlanningPort,
} from '../domain/care-planning.port.js';
import {
  SAFETY_DECISION_PORT,
  type SafetyDecisionPort,
} from '../domain/safety-decision.port.js';
import { ContextBuilder } from './context-builder.service.js';

type AnswerKindEnum = AnswerKind;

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
  ) {}

  async sendMessage(
    actor: AuthenticatedActor,
    input: SendAssistantMessageDto,
  ): Promise<AssistantResponse> {
    const text = (input.text ?? input.transcript ?? '').trim();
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
      conversation = await this.repo.createConversation(actor.householdId, {
        screen: input.screenContext?.screen,
        speciesId: input.screenContext?.speciesId,
        farmId: input.screenContext?.farmId,
        siteId: input.screenContext?.siteId,
        unitId: input.screenContext?.unitId,
        location: {
          provinceCode: household.provinceCode,
          communeCode: household.communeCode,
        },
      });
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
    let modelVersion = 'policy.v1';
    let promptVersion = 'assistant.v1';
    let kbVersion = 'none';

    if (isPrescriptionRequest(text)) {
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
    } else {
      const extraction = await this.ai.extract(text, {
        householdId: actor.householdId,
        conversationId: conversation.id,
      });
      primaryIntent = selectPrimaryIntent(extraction);
      if (
        isApplicationConsequenceQuestion(text) &&
        primaryIntent !== 'safety_check'
      ) {
        primaryIntent = 'safety_check';
      }
      const routed = await this.route({
        actor,
        conversationId: conversation.id,
        text,
        modality,
        snapshot,
        extraction,
        primaryIntent,
        screenContext: input.screenContext,
        captureSessionId: input.captureSessionId,
        requestedUnitId: built.requestedUnitId,
        requestedSiteId: built.requestedSiteId,
      });
      core = routed.core;
      modelVersion = routed.modelVersion;
      promptVersion = routed.promptVersion;
      kbVersion = routed.kbVersion;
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
        question: text,
        modality,
        clientMessageId: input.clientMessageId,
        answerText,
        answerKind: logKind,
        citations: core.answer?.citations ?? [],
        kbVersion: core.answer?.kbVersion ?? kbVersion,
        modelVersion: core.answer?.modelVersion ?? modelVersion,
        promptVersion: core.answer?.promptVersion ?? promptVersion,
        metadata: {
          kind: core.kind,
          intent: primaryIntent,
          policyVersion: core.policyVersion,
          contextVersion: snapshot.version,
          assistantResponse: responseWithoutIds,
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

  private async route(input: {
    actor: AuthenticatedActor;
    conversationId: string;
    text: string;
    modality: MessageModality;
    snapshot: ContextSnapshot;
    extraction: IntentExtractionResult;
    primaryIntent: string;
    screenContext?: SendAssistantMessageDto['screenContext'];
    captureSessionId?: string;
    requestedUnitId?: string;
    requestedSiteId?: string;
  }): Promise<{
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
  }> {
    const { actor, text, snapshot, primaryIntent } = input;
    const screen = input.screenContext;

    if (primaryIntent === 'safety_check') {
      const evaluation = await this.safety.evaluatePreHarvest({
        householdId: actor.householdId,
        question: text,
        unitId: input.requestedUnitId,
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
              citations: [],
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

    if (primaryIntent === 'ask_question' || primaryIntent === 'uncertain') {
      const dataAnswer = answerHouseholdDataQuestion(text, snapshot);
      if (dataAnswer) return dataAnswer;
    }

    if (primaryIntent === 'request_care_plan') {
      const proposal = await this.carePlanning.proposePlan({
        householdId: actor.householdId,
        text,
        speciesLabel: screen?.speciesId,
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
      const answer = await this.advisory.generateAnswer(actor, {
        question: text,
        conversationId: input.conversationId,
        speciesId: screen?.speciesId,
        screen: screen?.screen,
        unitId: input.requestedUnitId,
        siteId: input.requestedSiteId,
        contextSnapshot: snapshot,
      });
      return this.advisoryCore(answer, ASSISTANT_POLICY_VERSION);
    }

    if (
      primaryIntent === 'declare_farm_profile' ||
      primaryIntent === 'update_farm_profile'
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

    if (primaryIntent === 'uncertain') {
      const open = await this.capture.findContinuableSession(
        actor,
        input.conversationId,
        input.captureSessionId,
      );
      if (open) {
        return this.captureFlow(input, snapshot, open.sessionId);
      }
    }

    if (primaryIntent === 'ask_question') {
      const answer = await this.advisory.generateAnswer(actor, {
        question: text,
        conversationId: input.conversationId,
        speciesId: screen?.speciesId,
        screen: screen?.screen,
        unitId: input.requestedUnitId,
        siteId: input.requestedSiteId,
        contextSnapshot: snapshot,
      });
      return this.advisoryCore(answer, ASSISTANT_POLICY_VERSION);
    }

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

  private async captureFlow(
    input: {
      actor: AuthenticatedActor;
      conversationId: string;
      text: string;
      modality: MessageModality;
      extraction: IntentExtractionResult;
      screenContext?: SendAssistantMessageDto['screenContext'];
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
      { preExtracted: input.extraction, skipUserTurn: true },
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
  const household = snapshot.household;
  const isAreaQuestion =
    /\b(vuon (?:nha )?(?:toi|minh|em)|dien tich (?:vuon|ho so|cua toi)|vuon toi bao nhieu|bao nhieu m2|bao nhieu met vuong)\b/.test(
      normalized,
    );
  const isGroupQuestion =
    /\b(nha toi co tre|co tre nho|co nguoi cao tuoi|co phu nu mang thai|nhom can chu y)\b/.test(
      normalized,
    );
  const isGoalQuestion =
    /\b(muc tieu (?:cua )?(?:toi|ho|gia dinh|san xuat)|toi dang theo duoi muc tieu)\b/.test(
      normalized,
    );
  const isCropQuestion =
    /\b((?:toi|minh|nha toi|vuon (?:nha )?toi) (?:dang )?trong (?:gi|nhung gi)|cay trong cua (?:toi|minh))\b/.test(
      normalized,
    );
  const isLocationQuestion =
    /\b((?:toi|minh|nha toi) o (?:dau|tinh nao|xa nao)|dia ban cua (?:toi|ho)|vi tri cua (?:toi|ho))\b/.test(
      normalized,
    );
  if (
    !isAreaQuestion &&
    !isGroupQuestion &&
    !isGoalQuestion &&
    !isCropQuestion &&
    !isLocationQuestion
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
    const labels: Record<string, string> = {
      children: 'trẻ nhỏ',
      elderly: 'người cao tuổi',
      pregnant: 'phụ nữ mang thai',
    };
    return grounded(
      `Hồ sơ hộ ghi nhận nhóm cần chú ý: ${groups.map((group) => labels[group] ?? group).join(', ')}.`,
      ['household.sensitiveGroups'],
    );
  }
  if (isGoalQuestion) {
    const goals = household.goals;
    if (!Array.isArray(goals) || goals.length === 0)
      return fallback('mục tiêu sản xuất');
    const labels: Record<string, string> = {
      family_food: 'tự cung tự cấp',
      market_sale: 'bán ra thị trường',
      safe_produce: 'sản xuất an toàn',
      cost_saving: 'tiết kiệm chi phí',
    };
    return grounded(
      `Mục tiêu hiện tại của hộ: ${goals.map((goal) => labels[goal] ?? goal).join(', ')}.`,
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
  return null;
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

function resolveModality(input: SendAssistantMessageDto): MessageModality {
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

function withTasksSummary(
  summary: string,
  tasks?: Array<{ title: string; dueDate?: string; offsetDays?: number }>,
): string {
  if (!tasks || tasks.length === 0) return summary;
  const lines = tasks.slice(0, 5).map((task) => {
    const when =
      task.dueDate ??
      (task.offsetDays !== undefined ? `sau ${task.offsetDays} ngày` : '');
    return `• ${task.title}${when ? ` (${when})` : ''}`;
  });
  return `${summary}\n${lines.join('\n')}`;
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
