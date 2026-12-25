import type { MessageModality } from '@prisma/client';
import type {
  IntentExtractionResult,
  ToolPlannerPort,
} from '../../../platform/ai-gateway/domain/ai.ports.js';
import type { IntentMode } from '../../../platform/ai-gateway/domain/intent.js';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import type { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { UNSAVED_SPRAY_ANSWER } from '../../../shared/safety/safety-text.js';
import { OUT_OF_SCOPE_ANSWER } from '../../../shared/scope/assistant-scope.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { toVietnamDateString } from '../../../shared/time/vietnam-time.js';
import { SAFETY_REFUSAL_ANSWER } from '../../advisory/domain/advisory-policy.js';
import type { TurnCharge } from '../../billing/domain/quota.types.js';
import {
  type PlannedSession,
  type PlannedTurn,
  problemPrompt,
} from '../../capture/application/drafting/capture-planned-turn.js';
import { isCorrection } from '../../capture/application/drafting/capture-support.js';
import { isAllowedIntent } from '../../capture/domain/draft-validator.js';
import type { SafetyDecisionPort } from '../../safety-decision/domain/safety-decision.port.js';
import type { WeatherService } from '../../weather/application/weather.service.js';
import { formatWeatherAnswer } from '../../weather/application/weather-answer.js';
import {
  ASSISTANT_POLICY_VERSION,
  type AssistantAnswer,
  type AssistantAnswerKind,
  type AssistantScreenContext,
} from '../domain/assistant.types.js';
import {
  ASSISTANT_TOOLS_VERSION,
  applyCorrections,
  type ReadCall,
} from '../domain/assistant-tools.js';
import type { SessionContext } from '../domain/follow-up.js';
import {
  type AdvisoryRequest,
  AI_DAILY_LIMIT_ANSWER,
  answerHouseholdDataQuestion,
  type CoreAnswer,
  describeGardenUnits,
  mentionsSpecies,
  policyAnswer,
  type RoutedAnswer,
  type RouteInput,
} from './assistant-reply-support.js';
import { isPlanRateLimited } from './authorize-call.js';
import { draftRefusal } from './draft-command.js';
import {
  askDraftAgain,
  type OpenDraft,
  openDraftReminder,
  withNote,
} from './draft-turn.js';
import {
  asksForPrescription,
  productNamedIn,
  unitLabel,
} from './garden-check.js';
import { isUnsupportedRequest, planTurn, type TurnPlan } from './plan-turn.js';
import { answerScheduleQuestion } from './schedule-question.js';

const NOT_DONE_ANSWER =
  'Việc này chưa làm nên mình chưa ghi. Làm xong bạn nói mình ghi nhé.';
const NOT_DONE_NOTE = 'Việc chưa làm thì mình chưa ghi.';
const UNSAVED_SPRAY_NOTE =
  'Lưu lần dùng này xong mình mới tính được ngày thu hoạch.';
const RATE_LIMITED_ANSWER =
  'Bạn gửi hơi nhanh nên mình tạm nghỉ một chút. Bạn thử lại sau ít phút nhé.';
const PLAN_FALLBACK_CODES: Record<string, true> = {
  AI_CAPABILITY_UNSUPPORTED: true,
  AI_TIMEOUT: true,
  AI_PROVIDER_UNAVAILABLE: true,
  AI_PROVIDER_FAILED: true,
  AI_RATE_LIMITED: true,
  AI_INVALID_OUTPUT: true,
};

const SAYS_ASKING =
  /^(?:(?:cho|a|oi|toi|minh|em|muon|can|dang)\s+)*hoi\s+(?!lai\b)\S/;

export interface PlannedTurnResult {
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
  primaryIntent: string;
  primaryMode: IntentMode;
  extraMetadata: Record<string, unknown>;
  /** The reply already says what became of the open draft. */
  draftHandled?: boolean;
}

/** The household has no reading left; only the local rules may still help. */
export const OUT_OF_TURNS: Record<string, true> = {
  rate_limited: true,
  ai_daily_limit: true,
};

export interface AssistantPlanInput {
  actor: AuthenticatedActor;
  conversationId: string;
  text: string;
  modality: MessageModality;
  snapshot: ContextSnapshot;
  session: SessionContext;
  openCapture: OpenDraft | null;
  draftSessionId?: string;
  screenContext?: AssistantScreenContext;
  captureSessionId?: string;
  requestedUnitId?: string;
  requestedSiteId?: string;
  householdName?: string;
  requestId: string;
  onPartial?: (text: string) => void;
  charge?: TurnCharge;
}

export interface CaptureFlowInput {
  actor: AuthenticatedActor;
  conversationId: string;
  text: string;
  modality: MessageModality;
  extraction: IntentExtractionResult;
  screenContext?: AssistantScreenContext;
  captureSessionId?: string;
  /** Checked changes to the open draft; replaces reading the sentence. */
  planned?: PlannedTurn;
}

export interface CaptureFlowResult {
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
  intent?: string;
  /** Every kind of work now in the draft. */
  intents?: string[];
  planned?: PlannedSession['planned'] & {
    /** Nothing is missing, so what could not be read was a correction. */
    complete: boolean;
  };
}

export interface AssistantPlanRunnerDeps {
  prisma?: Pick<PrismaService, 'aiCallLog'>;
  planner?: ToolPlannerPort;
  capture: {
    findContinuableSession(
      actor: { householdId: string },
      conversationId: string,
      captureSessionId?: string,
      options?: { includeDraftIntentSummary?: boolean },
    ): Promise<{
      draftIntents?: string[];
      draftUnitIds?: string[];
    } | null>;
  };
  safety: Pick<SafetyDecisionPort, 'reviewProduct'>;
  advisoryWithDraftReminder(input: AdvisoryRequest): Promise<{
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
  }>;
  harvestSafetyResult(
    actor: AuthenticatedActor,
    question: string,
    unitId?: string,
    siteId?: string,
  ): Promise<RoutedAnswer>;
  clarifyPicker(interpreted?: string): RoutedAnswer;
  planFlow(input: RouteInput): Promise<RoutedAnswer | null>;
  captureFlow(
    input: CaptureFlowInput,
    snapshot: ContextSnapshot,
    existingSessionId?: string,
  ): Promise<CaptureFlowResult>;
  weather?: Pick<WeatherService, 'getCurrent'>;
}

/** Server-side planner turn: tools, guards, reads and capture proposals. */
export class AssistantPlanRunner {
  constructor(private readonly deps: AssistantPlanRunnerDeps) {}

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
          text: OUT_OF_SCOPE_ANSWER,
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
      charge?: TurnCharge;
      skipDraftReminder?: boolean;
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
        const units = describeGardenUnits(readText, snapshot);
        if (units) return policyAnswer(units, 'GROUNDED').core;
        return policyAnswer(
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
          return policyAnswer(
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
      case 'read_weather': {
        const fromDate =
          typeof read.args.fromDate === 'string'
            ? read.args.fromDate.trim()
            : null;
        const toDate =
          typeof read.args.toDate === 'string' ? read.args.toDate.trim() : null;
        let result: unknown = null;
        try {
          result = await this.deps.weather?.getCurrent(actor.householdId);
        } catch {
          result = null;
        }
        const formatted = formatWeatherAnswer({
          result,
          fromDate,
          toDate,
          locationLabel: 'khu vực của bạn',
        });
        if (formatted?.kind === 'ANSWER') {
          return {
            kind: 'ANSWER',
            policyVersion: ASSISTANT_POLICY_VERSION,
            answer: {
              text: formatted.text,
              citations: [
                { title: 'Dữ liệu thời tiết của hộ', source: 'weather' },
              ],
              answerKind: 'GROUNDED',
              modelVersion: 'policy.v1',
              promptVersion: 'advisory-weather.v1',
            },
          };
        }
        if (formatted?.kind === 'NO_DATA') {
          return {
            kind: 'ANSWER',
            policyVersion: ASSISTANT_POLICY_VERSION,
            answer: {
              text: formatted.text,
              citations: [],
              answerKind: 'FALLBACK',
              modelVersion: 'policy.v1',
              promptVersion: 'advisory-weather.v1',
            },
          };
        }
        return (
          await this.deps.advisoryWithDraftReminder({
            actor,
            conversationId: input.conversationId,
            question: readText,
            screenContext: input.screenContext,
            snapshot: input.snapshot,
            captureSessionId: input.captureSessionId,
            requestedUnitId: input.requestedUnitId,
            requestedSiteId: input.requestedSiteId,
            onPartial: input.onPartial,
            charge: input.charge,
            skipDraftReminder: input.skipDraftReminder,
            weather: true,
          })
        ).core;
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
              text: SAFETY_REFUSAL_ANSWER,
              citations: [],
              answerKind: 'REFUSED',
            },
          };
        }
        const routed = await this.deps.advisoryWithDraftReminder({
          actor,
          conversationId: input.conversationId,
          question,
          screenContext: input.screenContext,
          snapshot,
          captureSessionId: input.captureSessionId,
          requestedUnitId: input.requestedUnitId,
          requestedSiteId: input.requestedSiteId,
          onPartial: input.onPartial,
          charge: input.charge,
          skipDraftReminder: input.skipDraftReminder,
          skipWeatherDetection: true,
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
          return policyAnswer(UNSAVED_SPRAY_ANSWER, 'FALLBACK').core;
        }
        const routed = await this.deps.harvestSafetyResult(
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
          return policyAnswer(
            'Bạn muốn kiểm tra sản phẩm cho luống, ao hay chuồng nào? Nói tên giúp mình nhé.',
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
                'Bạn đang dùng loại phân, thuốc hay sản phẩm nào? Đọc tên in trên bao bì giúp mình nhé.',
              options: [],
            },
          };
        }
        const review = await this.deps.safety.reviewProduct({
          householdId: actor.householdId,
          unitId: unit.id,
          unitLabel: label,
          productText: product,
        });
        if (review) {
          return policyAnswer(review.text, 'GROUNDED', review).core;
        }
        return {
          kind: 'CLARIFY',
          policyVersion: ASSISTANT_POLICY_VERSION,
          clarification: {
            question: `Mình chưa biết sản phẩm "${product}". Bạn đọc lại đúng tên in trên bao bì giúp mình nhé.`,
            options: [],
          },
        };
      }
      default:
        return policyAnswer(
          'Mình chưa hiểu ý bạn. Bạn nói lại giúp mình nhé.',
          'FALLBACK',
        ).core;
    }
  }

  /** Without a model the local rules read every reply. */
  get ready(): boolean {
    const { planner } = this.deps;
    return planner !== undefined && planner.isConfigured?.() !== false;
  }

  /** Checked before the turn limit and before any shortcut into a draft. */
  refuseUnsupported(text: string): PlannedTurnResult | null {
    return this.ready && isUnsupportedRequest(text)
      ? this.unsupportedResult()
      : null;
  }

  async tryPlanTurn(
    input: AssistantPlanInput,
  ): Promise<PlannedTurnResult | null> {
    if (
      this.deps.prisma &&
      (await isPlanRateLimited(this.deps.prisma, input.actor.householdId))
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
    const { planner } = this.deps;
    if (!planner || planner.isConfigured?.() === false) return null;
    const readTurn = () =>
      planTurn({
        planner,
        transcript: input.text,
        modality: input.modality as 'TEXT' | 'VOICE' | 'CHIP',
        snapshot: input.snapshot,
        session: input.session,
        draft: input.openCapture
          ? {
              entityTypes: input.openCapture.draftEntityTypes,
              fields: input.openCapture.draftFields,
              pendingSlot: input.openCapture.pendingSlot,
              items: input.openCapture.draftItems,
              options: input.openCapture.options,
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
    let plan: TurnPlan;
    const startedAt = Date.now();
    try {
      plan = await readTurn().catch((error: unknown) => {
        // A connection dropped at once is worth one more try; the older reader
        // that takes over otherwise understands far less.
        if (
          error instanceof DomainError &&
          error.code === 'AI_PROVIDER_UNAVAILABLE' &&
          Date.now() - startedAt < 1_500
        ) {
          return readTurn();
        }
        throw error;
      });
    } catch (error) {
      const code = error instanceof DomainError ? error.code : '';
      if (code === 'AI_DAILY_LIMIT') {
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
          primaryIntent: 'ai_daily_limit',
          primaryMode: 'ASK',
          extraMetadata: {},
        };
      }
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
            text: SAFETY_REFUSAL_ANSWER,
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
    const open = input.openCapture;
    const asksHarvest = plan.audit.some(
      (entry) => entry.tool === 'check_harvest_safety',
    );
    // Read before the draft changes: fixing a spray does not make it saved.
    const inputBefore =
      open && asksHarvest ? await this.draftHasInput(input, open) : false;
    const drafted = open ? await this.changeDraft(input, plan, open) : null;

    if (plan.ask === 'UNSUPPORTED' && !drafted) {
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
    if (plan.ask === 'NOT_DONE_YET' && !drafted) {
      return {
        core: {
          kind: 'ANSWER',
          policyVersion: ASSISTANT_POLICY_VERSION,
          answer: {
            text: open
              ? `${NOT_DONE_ANSWER}\n\n${openDraftReminder(open)}`
              : NOT_DONE_ANSWER,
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
    if (plan.needsUnitChoice && !drafted) {
      return {
        core: {
          kind: 'CLARIFY',
          policyVersion: ASSISTANT_POLICY_VERSION,
          clarification: {
            question:
              'Việc này áp dụng cho luống, ao hay chuồng nào? Bạn chọn hoặc nói tên giúp mình nhé.',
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

    const harvestCheckRequested = drafted
      ? asksHarvest
      : plan.reads.some((read) => read.tool === 'check_harvest_safety');
    const draftSessionId = open?.sessionId ?? input.draftSessionId;
    let unsavedSpray = false;
    if (harvestCheckRequested) {
      const harvestUnitId = plan.unit?.id;
      const sameTurnInput = plan.extraction.items.some(
        (item) =>
          item.intent === 'record_input_application' &&
          (!item.unitId || !harvestUnitId || item.unitId === harvestUnitId),
      );
      let openInput = false;
      if (drafted) {
        // Whatever the bed: the change and the question may be about both.
        openInput =
          inputBefore ||
          (drafted.intents ?? []).includes('record_input_application');
      } else if (!sameTurnInput && draftSessionId) {
        try {
          const openDraft = await this.deps.capture.findContinuableSession(
            input.actor,
            input.conversationId,
            draftSessionId,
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

    const capturedItems = drafted
      ? []
      : plan.extraction.items.filter((item) => isAllowedIntent(item.intent));
    if (
      !drafted &&
      unsavedSpray &&
      plan.reads.length === 0 &&
      capturedItems.length === 0
    ) {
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

    // "Tôi hỏi nuôi gà" already says it is a question; asking "hỏi hay ghi?"
    // back would not have listened.
    if (
      !drafted &&
      plan.reads.length === 0 &&
      capturedItems.length === 0 &&
      SAYS_ASKING.test(normalizeText(input.text)) &&
      mentionsSpecies(input.text)
    ) {
      plan.reads.push({
        tool: 'search_knowledge',
        args: {},
        heard: input.text,
        corrections: [],
        understood: input.text,
      });
    }
    const hasWork =
      drafted !== null || plan.reads.length > 0 || capturedItems.length > 0;
    const interpreted =
      normalizeText(plan.understoodText) !== normalizeText(input.text)
        ? plan.understoodText
        : undefined;
    if (!hasWork) {
      return {
        core: open
          ? askDraftAgain(open)
          : this.deps.clarifyPicker(interpreted).core,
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
              charge: input.charge,
              // The question of the draft is repeated once, at the end.
              skipDraftReminder: open !== null,
            }),
          };
        } catch (error) {
          if (error instanceof DomainError && error.code === 'AI_DAILY_LIMIT') {
            return { rateLimited: true as const };
          }
          return { error: true as const };
        }
      }),
    );
    const readAnswers: AssistantAnswer[] = [];
    let quotaAnswer: AssistantAnswer | undefined;
    for (const result of readResults) {
      const answer = result.core?.answer;
      if (!answer) continue;
      if (answer.text === AI_DAILY_LIMIT_ANSWER) {
        if (!readAnswers.some((item) => item.text === AI_DAILY_LIMIT_ANSWER)) {
          readAnswers.push(answer);
        }
        continue;
      }
      if (answer.quota) {
        if (!quotaAnswer) {
          quotaAnswer = answer;
          readAnswers.push(answer);
        }
        continue;
      }
      readAnswers.push(answer);
    }
    if (
      readResults.some((result) => 'rateLimited' in result) &&
      !readAnswers.some((item) => item.text === AI_DAILY_LIMIT_ANSWER)
    ) {
      readAnswers.push({
        text: AI_DAILY_LIMIT_ANSWER,
        citations: [],
        answerKind: 'FALLBACK',
      });
    }
    const quota = readAnswers.find((answer) => answer.quota)?.quota;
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
          ...(quota ? { quota } : {}),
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

    if (open && !drafted && capturedItems.length === 0 && readCore?.answer) {
      readCore = withNote(readCore, openDraftReminder(open), 'AFTER');
    }

    let proposeCore: CoreAnswer | undefined = drafted?.core;
    let proposeMeta = drafted ?? {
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
          const routed = await this.deps.planFlow({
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
            charge: input.charge,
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
          const routed = await this.deps.captureFlow(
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
      core = {
        ...proposeCore,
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
      core = policyAnswer(
        'Mình chưa làm được phần ghi nhận này. Bạn thử lại nhé.',
        'FALLBACK',
      ).core;
    } else {
      core = this.deps.clarifyPicker(interpreted).core;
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
      ...drafted?.state,
      plan: planMeta,
    };
    const primaryIntent =
      (drafted ? 'draft_change' : capturedItems[0]?.intent) ??
      plan.reads[0]?.tool ??
      'ask_question';
    const primaryMode: IntentMode = drafted
      ? 'LOG'
      : capturedItems.length > 0
        ? plan.extraction.mode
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
      ...(drafted ? { draftHandled: true } : {}),
    };
  }

  private async draftHasInput(
    input: AssistantPlanInput,
    open: OpenDraft,
  ): Promise<boolean> {
    const draft = await this.deps.capture.findContinuableSession(
      input.actor,
      input.conversationId,
      open.sessionId,
      { includeDraftIntentSummary: true },
    );
    return draft?.draftIntents?.includes('record_input_application') ?? false;
  }

  /**
   * Applies what the sentence says about the open draft, before anything else
   * is answered. Null when it says nothing about it, or when the older path
   * reads it: a correction the model took for new work, a household profile.
   */
  private async changeDraft(
    input: AssistantPlanInput,
    plan: TurnPlan,
    open: OpenDraft,
  ): Promise<(CaptureFlowResult & { state: Record<string, unknown> }) | null> {
    const { draftVersion } = open;
    if (draftVersion === undefined) return null;
    const newItems = plan.extraction.items.filter((item) =>
      isAllowedIntent(item.intent),
    );
    if (plan.draftChanges.length === 0 && plan.draftProblems.length === 0) {
      if (
        newItems.length === 0 ||
        isCorrection(plan.understoodText) ||
        newItems.every(({ intent }) => intent === 'request_care_plan') ||
        open.draftEntityTypes?.includes('HOUSEHOLD_PROFILE')
      ) {
        return null;
      }
    }
    const failed = (core: CoreAnswer) => ({
      core,
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-capture.v1',
      kbVersion: 'none',
      state: {},
    });
    let routed: CaptureFlowResult;
    try {
      routed = await this.deps.captureFlow(
        {
          actor: input.actor,
          conversationId: input.conversationId,
          // A day inside a question ("hôm qua có mưa không") is not the work's.
          text:
            plan.reads
              .reduce(
                (rest, read) =>
                  rest.replace(
                    applyCorrections(read.heard, read.corrections),
                    ' ',
                  ),
                plan.understoodText,
              )
              .trim() || plan.understoodText,
          modality: input.modality,
          extraction: plan.extraction,
          screenContext: input.screenContext,
          planned: {
            draftVersion,
            changes: plan.draftChanges,
            newItems,
            problems: plan.draftProblems.map(({ field }) => ({
              field,
              reason: 'UNREADABLE',
            })),
          },
        },
        input.snapshot,
        open.sessionId,
      );
    } catch (error) {
      return failed(
        error instanceof DomainError
          ? draftRefusal(error)
          : policyAnswer(
              'Mình chưa làm được phần ghi nhận này. Bạn thử lại nhé.',
              'FALLBACK',
            ).core,
      );
    }
    const { changed, problems, emptied, complete } = routed.planned ?? {
      changed: true,
      problems: [],
      emptied: false,
      complete: false,
    };
    const notes = [
      plan.ask === 'UNSUPPORTED' ? OUT_OF_SCOPE_ANSWER : '',
      plan.guardReasons.includes('NOT_DONE_YET') ? NOT_DONE_NOTE : '',
      !changed &&
      problems.length === 0 &&
      !emptied &&
      routed.core.kind === 'PROPOSAL'
        ? 'Mình chưa sửa gì và chưa lưu.'
        : '',
    ].filter(Boolean);
    const core =
      notes.length > 0
        ? withNote(routed.core, notes.join(' '), 'BEFORE')
        : routed.core;
    return {
      ...routed,
      core,
      state: {
        ...(problemPrompt(problems)?.reason === 'ASK_ITEM'
          ? { awaitingItem: true }
          : (problems.length > 0 && complete) || emptied
            ? { awaitingFix: true }
            : {}),
      },
    };
  }
}
