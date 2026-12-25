import { Inject, Injectable, Optional } from '@nestjs/common';
import type {
  AnswerKind,
  FeedbackRating,
  MessageModality,
} from '@prisma/client';
import type {
  LlmAnswer,
  LlmPort,
} from '../../../platform/ai-gateway/domain/ai.ports.js';
import { LLM_PORT } from '../../../platform/ai-gateway/domain/ai.tokens.js';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { hasUnsavedInputApplication } from '../../../shared/context/unsaved-input-application.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  DomainError,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import {
  recommendsChemicalUse,
  unsafeAiTextReason,
} from '../../../shared/safety/ai-output-safety.js';
import {
  chemicalUseSignals,
  UNSAVED_SPRAY_ANSWER,
} from '../../../shared/safety/safety-text.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { QuotaService } from '../../billing/application/quota.service.js';
import {
  createTurnCharge,
  type QuotaState,
  type TurnCharge,
} from '../../billing/domain/quota.types.js';
import { quotaExceededText } from '../../billing/domain/quota-message.js';
import { KnowledgeService } from '../../knowledge/application/knowledge.service.js';
import { ReferenceCatalogService } from '../../knowledge/application/reference-catalog.service.js';
import type { KnowledgeSearchPort } from '../../knowledge/domain/knowledge-search.port.js';
import { KNOWLEDGE_SEARCH_PORT } from '../../knowledge/domain/knowledge-search.port.js';
import {
  SAFETY_DECISION_PORT,
  type SafetyDecisionPort,
} from '../../safety-decision/domain/safety-decision.port.js';
import { WeatherService } from '../../weather/application/weather.service.js';
import { answerWeatherQuestion } from '../../weather/application/weather-answer.js';
import {
  ADVISORY_REPOSITORY,
  type AdvisoryRepository,
} from '../domain/advisory.repository.js';
import {
  ACTION_ESCALATE_ANSWER,
  ADVISORY_POLICY_VERSION,
  asksForTreatment,
  classifyQuestion,
  describeKnowledgeScope,
  FALLBACK_ANSWER,
  isNationalScope,
  SAFETY_CONCLUSION_REFUSAL_ANSWER,
  SAFETY_REFUSAL_ANSWER,
  validateGroundedAnswer,
} from '../domain/advisory-policy.js';
import {
  hasExplicitWeatherPhrase,
  OUT_OF_SCOPE_ANSWER,
} from '../domain/assistant-scope.js';
import { modelContext } from '../domain/model-context.js';
import {
  AnswerCache,
  type AnswerCacheEntry,
  answerCacheKey,
  isGeneralQuestion,
} from './answer-cache.js';
import { isScopeRefusalText, withoutFertilizerDoses } from './web-answer.js';

const ASK_SPECIES_HINT =
  'Bạn vui lòng nêu rõ cây trồng hoặc vật nuôi đang hỏi để mình tìm đúng hướng dẫn.';

export interface AskQuestionInput {
  question: string;
  conversationId?: string;
  speciesId?: string;
  screen?: string;
  modality?: MessageModality;
  unitId?: string;
  siteId?: string;
  contextSnapshot?: ContextSnapshot;
  /** Set when the question is about a photo diagnosed in this conversation. */
  diagnosis?: DiagnosisFocus;
  /** Approved items about the disease the question names. */
  focusKnowledgeItemIds?: string[];
  /**
   * Called with the answer so far while it is being written. Every sentence
   * has passed the same source and dose checks as the final answer.
   */
  onPartial?: (text: string) => void;
  /** Shared across every branch of one assistant turn. */
  charge?: TurnCharge;
  /** Set by the planner's read_weather tool. */
  weather?: boolean;
  /** Planner already chose another tool; do not infer weather again. */
  skipWeatherDetection?: boolean;
}

export interface DiagnosisFocus {
  label: string;
  confidence: number;
  /** Species the photo shows; empty when unknown or outside the catalog. */
  speciesIds: string[];
  /** The crop/animal in the user's own words. */
  cropName?: string;
  /** Species the approved guidance was written for. */
  coveredSpeciesIds: string[];
  knowledgeItemId?: string;
  nonChemicalSteps: string[];
}

export interface AdvisoryAnswer {
  text: string;
  answerKind: AnswerKind;
  citations: unknown[];
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
  /** Set when the answer was served from the general-answer cache. */
  cache?: 'ANSWER';
  /** Present when the household has no questions left for this period. */
  quota?: QuotaState;
}

@Injectable()
export class AdvisoryService {
  private readonly answerCache = new AnswerCache();

  constructor(
    @Inject(ADVISORY_REPOSITORY)
    private readonly repo: AdvisoryRepository,
    private readonly households: HouseholdService,
    private readonly knowledge: KnowledgeService,
    @Inject(KNOWLEDGE_SEARCH_PORT)
    private readonly search: KnowledgeSearchPort,
    private readonly catalog: ReferenceCatalogService,
    @Inject(LLM_PORT)
    private readonly llm: LlmPort,
    @Inject(SAFETY_DECISION_PORT)
    private readonly safety: SafetyDecisionPort,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly quota?: QuotaService,
    @Optional() private readonly weather?: WeatherService,
  ) {}

  async ask(
    actor: { householdId: string; accountId?: string },
    input: AskQuestionInput,
  ) {
    const question = input.question.trim();
    if (!question) {
      throw badRequest('QUESTION_REQUIRED', 'Câu hỏi không được để trống.');
    }
    const { household } = await this.households.getHousehold(actor.householdId);

    let conversation = input.conversationId
      ? await this.repo.findConversationById(input.conversationId)
      : null;
    if (input.conversationId) {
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
          screen: input.screen,
          speciesId: input.speciesId,
          location: {
            provinceCode: household.provinceCode,
            communeCode: household.communeCode,
          },
        },
        actor.accountId,
      );
    }

    const modality: MessageModality = input.modality ?? 'TEXT';
    const charge = createTurnCharge(uuidv7());
    try {
      const answer = await this.generateAnswer(actor, {
        ...input,
        question,
        conversationId: conversation.id,
        charge,
      });
      const saved = await this.repo.appendExchange({
        conversationId: conversation.id,
        householdId: actor.householdId,
        accountId: actor.accountId,
        question,
        redactNames: [household.displayName],
        modality,
        answerText: answer.text,
        answerKind: answer.answerKind,
        citations: answer.citations,
        kbVersion: answer.kbVersion,
        modelVersion: answer.modelVersion,
        promptVersion: answer.promptVersion,
        policyVersion: ADVISORY_POLICY_VERSION,
        ...(answer.cache || answer.quota
          ? {
              metadata: {
                ...(answer.cache ? { cache: answer.cache } : {}),
                ...(answer.quota ? { quota: answer.quota } : {}),
              },
            }
          : {}),
      });
      return this.response(saved, conversation.id, answer);
    } finally {
      if (this.quota) await this.quota.settle(charge);
    }
  }

  /** Call as soon as a question is likely, to answer it sooner. */
  prepare(question: string): void {
    this.search.prepare?.(question);
  }

  /**
   * Produces an answer without persisting conversation messages so the
   * Assistant facade can own the single conversation history and idempotency.
   */
  async generateAnswer(
    actor: { householdId: string; accountId?: string },
    input: AskQuestionInput,
  ): Promise<AdvisoryAnswer> {
    if (input.charge) {
      return this.generateAnswerWithCharge(actor, input, input.charge);
    }
    const charge = createTurnCharge(uuidv7());
    try {
      return await this.generateAnswerWithCharge(actor, input, charge);
    } finally {
      if (this.quota) await this.quota.settle(charge);
    }
  }

  private async generateAnswerWithCharge(
    actor: { householdId: string; accountId?: string },
    input: AskQuestionInput,
    charge: TurnCharge,
  ): Promise<AdvisoryAnswer> {
    const question = input.question.trim();
    if (!question) {
      throw badRequest('QUESTION_REQUIRED', 'Câu hỏi không được để trống.');
    }
    const { household } = await this.households.getHousehold(actor.householdId);

    const route = classifyQuestion(question);
    if (route === 'SAFETY') {
      return {
        text: SAFETY_REFUSAL_ANSWER,
        answerKind: 'REFUSED',
        citations: [],
        kbVersion: 'none',
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-policy.v1',
      };
    }
    if (route === 'ACTION') {
      return {
        text: ACTION_ESCALATE_ANSWER,
        answerKind: 'ESCALATE',
        citations: [],
        kbVersion: 'none',
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-policy.v1',
      };
    }
    if (route === 'SAFETY_CHECK') {
      if (
        await hasUnsavedInputApplication(
          this.prisma,
          actor.householdId,
          input.unitId,
        )
      ) {
        return {
          text: UNSAVED_SPRAY_ANSWER,
          answerKind: 'FALLBACK',
          citations: [],
          kbVersion: 'none',
          modelVersion: 'policy.v1',
          promptVersion: 'advisory-safety.v1',
        };
      }
      const evaluation = await this.safety.evaluatePreHarvest({
        householdId: actor.householdId,
        question,
        unitId: input.unitId,
        siteId: input.siteId,
      });
      const policyVersion = evaluation.policyVersion || 'safety.unknown.v1';
      if (evaluation.verdict === 'C') {
        return {
          text: evaluation.message ?? SAFETY_REFUSAL_ANSWER,
          answerKind: 'REFUSED',
          citations: evaluation.evidenceRefs.map((ref) => ({
            source: 'safety_decision',
            type: ref.type,
            id: ref.id,
          })),
          kbVersion: `safety:${policyVersion}`,
          modelVersion: 'policy.v1',
          promptVersion: 'advisory-safety.v1',
        };
      }
      if (
        evaluation.available &&
        evaluation.dataCompleteness === 'COMPLETE' &&
        evaluation.verdict &&
        evaluation.safeFrom
      ) {
        const remaining =
          evaluation.remainingDays !== undefined
            ? ` Còn khoảng ${evaluation.remainingDays} ngày.`
            : '';
        return {
          text: `Theo dữ liệu đã ghi, có thể thu hoạch an toàn từ ${evaluation.safeFrom}.${remaining}`,
          answerKind: 'GROUNDED',
          citations: evaluation.evidenceRefs.map((ref) => ({
            source: 'safety_decision',
            type: ref.type,
            id: ref.id,
          })),
          kbVersion: `safety:${policyVersion}`,
          modelVersion: 'policy.v1',
          promptVersion: 'advisory-safety.v1',
        };
      }
      return {
        text: evaluation.message ?? SAFETY_CONCLUSION_REFUSAL_ANSWER,
        answerKind: 'FALLBACK',
        citations: [],
        kbVersion: `safety:${policyVersion}`,
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-safety.v1',
      };
    }

    if (
      input.weather === true ||
      (!input.skipWeatherDetection && hasExplicitWeatherPhrase(question))
    ) {
      const weatherAnswer = await this.tryWeatherAnswer(
        actor,
        input,
        charge,
        household,
      );
      if (weatherAnswer) return weatherAnswer;
      const webAnswer = await this.tryWebAnswer(
        actor,
        input,
        charge,
        'web',
        {
          provinceCode: household.provinceCode,
          communeCode: household.communeCode,
        },
        household.displayName,
      );
      if (webAnswer) return webAnswer;
      await this.knowledge.recordNoAnswer({
        question,
        normalizedQuestion: question,
        redactNames: [household.displayName],
        context: {
          householdId: actor.householdId,
          speciesId: input.speciesId,
          provinceCode: household.provinceCode,
          reason: 'NO_WEATHER_DATA',
        },
      });
      return {
        text: `${FALLBACK_ANSWER} Mình chưa có dự báo thời tiết phù hợp cho thời điểm này.`,
        answerKind: 'FALLBACK',
        citations: [],
        kbVersion: 'none',
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-weather.v1',
      };
    }

    const focus = input.diagnosis;
    const focusSpecies = focus?.speciesIds.filter((id) =>
      focus.coveredSpeciesIds.includes(id),
    );
    const species = focus
      ? {
          // Outside its species the guidance is still read, as general advice.
          speciesIds: focusSpecies?.length
            ? focusSpecies
            : focus.coveredSpeciesIds,
          likelySpeciesIds: [],
        }
      : await this.resolveSpeciesScope(question, input);
    const general = Boolean(focus && !focusSpecies?.length);
    const speciesHint =
      species.speciesIds.length === 0 && !('unknownSpecies' in species)
        ? ` ${ASK_SPECIES_HINT}`
        : '';
    const location = await this.resolveRequestedLocation({
      question,
      householdProvinceCode: household.provinceCode,
      householdCommuneCode: household.communeCode,
    });
    if (location.ambiguous) {
      await this.knowledge.recordNoAnswer({
        question,
        normalizedQuestion: question,
        redactNames: [household.displayName],
        context: {
          householdId: actor.householdId,
          speciesId: input.speciesId,
          provinceCode: household.provinceCode,
          reason: 'AMBIGUOUS_REGION',
          ...(location.candidates?.length
            ? { candidates: location.candidates }
            : {}),
        },
      });
      return {
        text: location.candidates?.length
          ? `${FALLBACK_ANSWER} Tên khu vực bạn nêu trùng ở nhiều tỉnh/thành (${location.candidates.slice(0, 3).join('; ')}); bạn vui lòng ghi rõ tỉnh/thành phố.`
          : FALLBACK_ANSWER,
        answerKind: 'FALLBACK',
        citations: [],
        kbVersion: 'none',
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-region.v1',
      };
    }
    const retrieved = await this.search.search({
      question,
      ...species,
      focusKnowledgeItemIds: focus?.knowledgeItemId
        ? [focus.knowledgeItemId]
        : input.focusKnowledgeItemIds,
      regionCode: location.provinceCode,
      ...(location.communeCode ? { communeCode: location.communeCode } : {}),
    });

    const chunks = general
      ? retrieved.chunks.filter(
          (chunk) => chunk.knowledgeItemId === focus?.knowledgeItemId,
        )
      : retrieved.chunks;

    if (chunks.length === 0) {
      const webAnswer = await this.tryWebAnswer(
        actor,
        input,
        charge,
        retrieved.kbVersion,
        location,
        household.displayName,
      );
      if (webAnswer) return webAnswer;
      await this.knowledge.recordNoAnswer({
        question,
        normalizedQuestion: question,
        redactNames: [household.displayName],
        context: {
          householdId: actor.householdId,
          speciesId: input.speciesId,
          provinceCode: location.provinceCode,
          householdProvinceCode: household.provinceCode,
          reason: location.crossRegion
            ? 'NO_APPROVED_KNOWLEDGE_FOR_REGION'
            : 'NO_RETRIEVED_KNOWLEDGE',
        },
      });
      return {
        text: location.crossRegion
          ? `${FALLBACK_ANSWER} Mình cũng chưa có hướng dẫn riêng cho tỉnh bạn hỏi.`
          : `${FALLBACK_ANSWER}${speciesHint}`,
        answerKind: 'FALLBACK',
        citations: [],
        kbVersion: retrieved.kbVersion,
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-fallback.v1',
      };
    }

    const knowledge = chunks.map((item) => ({
      id: item.knowledgeItemId,
      version: item.version,
      title: item.title,
      summary: item.summary,
      excerpt: item.excerpt,
      kind: item.kind,
      chunkId: item.chunkId,
      ...(item.status ? { status: item.status } : {}),
      ...(item.sources ? { sources: item.sources } : {}),
      ...(item.scope ? { scope: item.scope } : {}),
      ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
    }));
    const grounding = {
      retrieved: knowledge,
      location: {
        regionCode: location.provinceCode,
        ...(location.communeCode ? { communeCode: location.communeCode } : {}),
      },
    };
    const lead = (conclusion: string) =>
      focus
        ? `Theo ảnh vừa chẩn đoán: ${focus.label} (độ tin cậy ${Math.round(focus.confidence * 100)}%). ${conclusion}`
        : conclusion;
    const { onPartial } = input;
    let shown = '';
    const cacheable = isGeneralQuestion(question, {
      snapshot: input.contextSnapshot,
      speciesIds: species.speciesIds,
      diagnosis: input.diagnosis,
    });
    const cacheKey = cacheable
      ? answerCacheKey({
          question,
          speciesIds: species.speciesIds,
          regionCode: location.provinceCode,
          communeCode: location.communeCode,
          knowledge,
        })
      : null;
    let cacheHit = false;
    let llmAnswer: LlmAnswer | undefined;
    let validated: ReturnType<typeof validateGroundedAnswer> = null;
    if (cacheKey) {
      const cached = this.answerCache.get(cacheKey);
      if (cached) {
        const checked = validateGroundedAnswer({
          llmAnswer: {
            conclusion: cached.conclusion,
            steps: cached.steps,
            citedKnowledgeIds: cached.citedKnowledgeIds,
            ...(cached.citedChunkIds
              ? { citedChunkIds: cached.citedChunkIds }
              : {}),
          },
          ...grounding,
        });
        if (checked) {
          validated = checked;
          cacheHit = true;
          llmAnswer = {
            conclusion: checked.conclusion,
            steps: checked.steps,
            citedKnowledgeIds: cached.citedKnowledgeIds,
            ...(cached.citedChunkIds
              ? { citedChunkIds: cached.citedChunkIds }
              : {}),
            modelVersion: cached.modelVersion,
            promptVersion: cached.promptVersion,
          };
        } else {
          this.answerCache.delete(cacheKey);
        }
      }
    }
    if (!llmAnswer && this.quota) {
      const consumed = await this.quota.consume({
        householdId: actor.householdId,
        kind: 'QUESTION',
        ref: charge.ref,
      });
      if (!consumed.allowed) {
        return {
          text: quotaExceededText(
            'QUESTION',
            consumed.state,
            consumed.planCode,
          ),
          answerKind: 'FALLBACK',
          citations: [],
          kbVersion: retrieved.kbVersion,
          modelVersion: 'policy.v1',
          promptVersion: 'advisory-quota.v1',
          quota: consumed.state,
        };
      }
      if (consumed.charged) charge.charged = true;
    }
    if (!llmAnswer) {
      llmAnswer = await this.llm.generateAnswer(
        {
          question:
            focus && !general
              ? `${question} (đang hỏi cho: ${focus.cropName ?? (await this.speciesNames(species.speciesIds)).join(', ')})`
              : question,
          knowledge,
          location: {
            provinceCode: household.provinceCode,
            communeCode: household.communeCode,
          },
          // General questions are answered without household context so the
          // answer can be shared; the photo may show another plant.
          context:
            general || cacheable
              ? undefined
              : modelContext(input.contextSnapshot),
        },
        {
          householdId: actor.householdId,
          conversationId: input.conversationId,
          policyVersion: ADVISORY_POLICY_VERSION,
          kbVersion: retrieved.kbVersion,
        },
        // General advice may still be swapped for the non-chemical steps, so it
        // is only shown whole.
        onPartial && !general
          ? (draft) => {
              const checked = validateGroundedAnswer({
                llmAnswer: draft,
                ...grounding,
              });
              if (!checked) return;
              const text = [
                lead(checked.conclusion),
                ...checked.steps.map((step) => `• ${step}`),
              ].join('\n');
              if (text === shown) return;
              shown = text;
              onPartial(text);
              charge.answered = true;
            }
          : undefined,
      );
      validated = validateGroundedAnswer({ llmAnswer, ...grounding });
      let modelAnswerUsed = Boolean(validated);
      if (focus && general) {
        if (
          validated &&
          chemicalUseSignals([validated.conclusion, ...validated.steps])
            .mentions
        ) {
          validated = null;
          modelAnswerUsed = false;
        }
        const [firstStep, ...otherSteps] = focus.nonChemicalSteps;
        if (!validated && firstStep && asksForTreatment(question)) {
          validated = validateGroundedAnswer({
            llmAnswer: {
              conclusion: firstStep,
              steps: otherSteps,
              citedKnowledgeIds: focus.knowledgeItemId
                ? [focus.knowledgeItemId]
                : [],
            },
            ...grounding,
          });
        }
      }
      if (modelAnswerUsed && validated) charge.answered = true;
      if (validated && cacheKey) {
        const entry: AnswerCacheEntry = {
          conclusion: validated.conclusion,
          steps: validated.steps,
          citedKnowledgeIds: validated.citations.map(
            (citation) => citation.knowledgeItemId,
          ),
          citedChunkIds: validated.citations
            .map((citation) => citation.chunkId)
            .filter((id): id is string => Boolean(id)),
          modelVersion: llmAnswer.modelVersion,
          promptVersion: llmAnswer.promptVersion,
        };
        this.answerCache.set(cacheKey, entry);
      }
    }

    if (!validated) {
      if (llmAnswer && isScopeRefusalText(llmAnswer.conclusion)) {
        return {
          text: OUT_OF_SCOPE_ANSWER,
          answerKind: 'REFUSED',
          citations: [],
          kbVersion: 'none',
          modelVersion: llmAnswer.modelVersion,
          promptVersion: llmAnswer.promptVersion,
        };
      }
      const webAnswer = await this.tryWebAnswer(
        actor,
        input,
        charge,
        retrieved.kbVersion,
        location,
        household.displayName,
      );
      if (webAnswer) return webAnswer;
      await this.knowledge.recordNoAnswer({
        question,
        normalizedQuestion: question,
        redactNames: [household.displayName],
        context: {
          householdId: actor.householdId,
          provinceCode: location.provinceCode,
          reason: 'INVALID_CITATIONS',
        },
      });
      return {
        text: `${FALLBACK_ANSWER}${speciesHint}`,
        answerKind: 'FALLBACK',
        citations: [],
        kbVersion: retrieved.kbVersion,
        modelVersion: llmAnswer.modelVersion,
        promptVersion: llmAnswer.promptVersion,
      };
    }

    // The general notice already says whom the guidance was written for.
    const scopeLine = general
      ? null
      : knowledgeScopeNotice(
          validated.citations,
          location.provinceCode,
          household.provinceCode,
        );
    const generalNotice =
      focus && general
        ? `• ${focus.cropName ? `Chưa có hướng dẫn riêng cho ${focus.cropName}` : 'Chưa rõ loại cây/con trong ảnh'}; đây là cách xử lý chung, không dùng thuốc, soạn cho: ${(await this.speciesNames(focus.coveredSpeciesIds)).join(', ')}. Hãy hỏi cán bộ khuyến nông trước khi dùng thuốc.`
        : null;
    const inferredSpecies =
      species.speciesIds.length === 0
        ? await this.citedSpeciesNames(validated.citations)
        : [];
    const answerText = [
      lead(validated.conclusion),
      ...validated.steps.map((step) => `• ${step}`),
      ...(inferredSpecies.length > 0
        ? [
            `• Câu hỏi chưa nêu rõ cây/con; hướng dẫn này áp dụng cho: ${inferredSpecies.join(', ')}.`,
          ]
        : []),
      ...(generalNotice ? [generalNotice] : []),
      ...(scopeLine ? [`• Phạm vi dữ liệu: ${scopeLine}`] : []),
    ].join('\n');
    return {
      text: answerText,
      answerKind: 'GROUNDED',
      citations: validated.citations,
      kbVersion: retrieved.kbVersion,
      modelVersion: llmAnswer.modelVersion,
      promptVersion: llmAnswer.promptVersion,
      ...(cacheHit ? { cache: 'ANSWER' as const } : {}),
    };
  }

  private async tryWeatherAnswer(
    actor: { householdId: string; accountId?: string },
    input: AskQuestionInput,
    charge: TurnCharge,
    household: {
      displayName: string;
      provinceCode: string;
      communeCode: string;
    },
  ): Promise<AdvisoryAnswer | null> {
    if (
      !this.weather ||
      (input.weather !== true &&
        (input.skipWeatherDetection ||
          !hasExplicitWeatherPhrase(input.question)))
    ) {
      return null;
    }
    if (!(await this.isHouseholdWeatherQuestion(input.question, household))) {
      return null;
    }
    const quotaBlock = await this.consumeQuestionQuota(
      actor,
      charge,
      'weather',
    );
    if (quotaBlock) return quotaBlock;
    let result: unknown;
    try {
      result = await this.weather.getCurrent(actor.householdId);
    } catch {
      return null;
    }
    const formatted = answerWeatherQuestion({
      result,
      question: input.question,
      locationLabel: 'khu vực của bạn',
    });
    if (!formatted) return null;
    if (formatted.kind === 'NO_DATA') {
      return {
        text: formatted.text,
        answerKind: 'FALLBACK',
        citations: [],
        kbVersion: 'weather',
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-weather.v1',
      };
    }
    charge.answered = true;
    return {
      text: formatted.text,
      answerKind: 'GROUNDED',
      citations: [{ title: 'Dữ liệu thời tiết của hộ', source: 'weather' }],
      kbVersion: 'weather',
      modelVersion: 'policy.v1',
      promptVersion: 'advisory-weather.v1',
    };
  }

  private async isHouseholdWeatherQuestion(
    question: string,
    household: { provinceCode: string; communeCode: string },
  ): Promise<boolean> {
    const resolution = await this.catalog
      .resolveLocationText(question)
      .catch(() => null);
    if (resolution?.match) {
      return (
        resolution.match.provinceCode === household.provinceCode &&
        resolution.match.communeCode === household.communeCode
      );
    }
    if (resolution?.ambiguous) return false;
    const mentions = await this.catalog
      .resolveProvinceMentions(question)
      .catch(() => []);
    if (mentions.length > 0) {
      return (
        mentions.length === 1 &&
        mentions[0]?.provinceCode === household.provinceCode
      );
    }
    return !weatherQuestionHasPlaceName(question);
  }

  private async consumeQuestionQuota(
    actor: { householdId: string },
    charge: TurnCharge,
    kbVersion: string,
  ): Promise<AdvisoryAnswer | null> {
    if (!this.quota || charge.charged) return null;
    const consumed = await this.quota.consume({
      householdId: actor.householdId,
      kind: 'QUESTION',
      ref: charge.ref,
    });
    if (!consumed.allowed) {
      return this.quotaExceededAnswer(
        consumed.state,
        consumed.planCode,
        kbVersion,
      );
    }
    if (consumed.charged) charge.charged = true;
    return null;
  }

  private quotaExceededAnswer(
    state: QuotaState,
    planCode: string | null,
    kbVersion: string,
  ): AdvisoryAnswer {
    return {
      text: quotaExceededText('QUESTION', state, planCode),
      answerKind: 'FALLBACK',
      citations: [],
      kbVersion,
      modelVersion: 'policy.v1',
      promptVersion: 'advisory-quota.v1',
      quota: state,
    };
  }

  private async tryWebAnswer(
    actor: { householdId: string; accountId?: string },
    input: AskQuestionInput,
    charge: TurnCharge,
    kbVersion: string,
    location: { provinceCode: string; communeCode?: string },
    householdName: string,
  ): Promise<AdvisoryAnswer | null> {
    if (input.diagnosis || !this.llm.supportsWebSearch?.()) return null;
    if (
      !charge.charged &&
      this.quota &&
      typeof this.quota.check === 'function'
    ) {
      const checked = await this.quota.check({
        householdId: actor.householdId,
        kind: 'QUESTION',
        ref: charge.ref,
      });
      if (!checked.allowed) {
        return this.quotaExceededAnswer(
          checked.state,
          checked.planCode,
          kbVersion,
        );
      }
    }
    try {
      const answer = await this.llm.generateAnswer(
        {
          question: input.question.trim(),
          knowledge: [],
          webSearch: true,
        },
        {
          householdId: actor.householdId,
          conversationId: input.conversationId,
          policyVersion: ADVISORY_POLICY_VERSION,
          kbVersion,
        },
      );
      const text = withoutFertilizerDoses(
        input.question,
        answer.conclusion.trim(),
      );
      if (!text) return null;
      if (isScopeRefusalText(text)) {
        return {
          text: OUT_OF_SCOPE_ANSWER,
          answerKind: 'REFUSED',
          citations: [],
          kbVersion: 'none',
          modelVersion: answer.modelVersion,
          promptVersion: answer.promptVersion,
        };
      }
      if (unsafeAiTextReason(text) || recommendsChemicalUse(text)) return null;
      if (!answer.webCitations?.length) {
        // "Bạn nuôi gà thịt hay gà đẻ?" states nothing, so it needs no source
        // and costs no question.
        if (!/^[^.!]*\?$/u.test(text) || text.length > 200) return null;
        return {
          text,
          answerKind: 'FALLBACK',
          citations: [],
          kbVersion: 'web',
          modelVersion: answer.modelVersion,
          promptVersion: answer.promptVersion,
        };
      }
      const quotaBlock = await this.consumeQuestionQuota(
        actor,
        charge,
        kbVersion,
      );
      if (quotaBlock) return quotaBlock;
      await this.knowledge.recordNoAnswer({
        question: input.question.trim(),
        normalizedQuestion: input.question.trim(),
        redactNames: [householdName],
        context: {
          householdId: actor.householdId,
          speciesId: input.speciesId,
          provinceCode: location.provinceCode,
          ...(location.communeCode
            ? { communeCode: location.communeCode }
            : {}),
          reason: 'ANSWERED_FROM_WEB',
        },
      });
      charge.answered = true;
      return {
        text,
        answerKind: 'GROUNDED',
        citations: answer.webCitations.map((citation) => ({
          title: citation.title,
          url: citation.url,
          source: 'web',
        })),
        kbVersion: 'web',
        modelVersion: answer.modelVersion,
        promptVersion: answer.promptVersion,
      };
    } catch (error) {
      if (error instanceof DomainError && error.code === 'AI_DAILY_LIMIT') {
        throw error;
      }
      return null;
    }
  }

  async feedback(
    actor: { householdId: string },
    answerId: string,
    input: {
      rating: FeedbackRating;
      reasonCode?: string;
      note?: string;
    },
  ) {
    const log = await this.repo.findAnswerLogById(answerId);
    if (!log || log.householdId !== actor.householdId) {
      throw notFound('ANSWER_NOT_FOUND', 'Không tìm thấy câu trả lời.');
    }
    return this.repo.upsertFeedback({
      answerId,
      householdId: actor.householdId,
      rating: input.rating,
      reasonCode: input.reasonCode,
      note: input.note?.trim() || undefined,
    });
  }

  listConversations(householdId: string) {
    return this.repo.listConversations(householdId);
  }

  createConversation(actor: { householdId: string; accountId?: string }) {
    return this.repo.createConversation(
      actor.householdId,
      { screen: 'ai' },
      actor.accountId,
    );
  }

  async getConversation(householdId: string, id: string) {
    const conversation = await this.repo.findConversationById(id);
    if (!conversation || conversation.householdId !== householdId) {
      throw notFound(
        'CONVERSATION_NOT_FOUND',
        'Không tìm thấy cuộc trò chuyện.',
      );
    }
    const messages = await this.repo.listMessages(id);
    return { conversation, messages };
  }

  async closeConversation(householdId: string, id: string) {
    const conversation = await this.repo.findConversationById(id);
    if (!conversation || conversation.householdId !== householdId) {
      throw notFound(
        'CONVERSATION_NOT_FOUND',
        'Không tìm thấy cuộc trò chuyện.',
      );
    }
    if (conversation.status === 'CLOSED') return conversation;
    return this.repo.closeConversation(id);
  }

  /**
   * Species named in the question win over the open screen. A generic name is
   * searched as a group, preferring what the household grows. Without any name,
   * household species are only a hint, never treated as stated by the user.
   */
  private async resolveSpeciesScope(
    question: string,
    input: AskQuestionInput,
  ): Promise<{
    speciesIds: string[];
    likelySpeciesIds: string[];
    unknownSpecies?: boolean;
  }> {
    const mentioned = await this.catalog.resolveQuestionSpecies(question);
    if (mentioned.unknownSpecies) {
      return { speciesIds: [], likelySpeciesIds: [], unknownSpecies: true };
    }
    const active = (input.contextSnapshot?.units ?? []).filter(
      (unit) => unit.status === 'ACTIVE',
    );
    const focused = active.filter((unit) => unit.id === input.unitId);
    const household = (focused.length > 0 ? focused : active).flatMap((unit) =>
      unit.speciesId ? [unit.speciesId] : [],
    );
    if (
      mentioned.speciesIds.length === 0 &&
      mentioned.groupSpeciesIds.length === 0
    ) {
      return {
        speciesIds: input.speciesId ? [input.speciesId] : [],
        likelySpeciesIds: [
          ...new Set([...household, ...mentioned.uncertainSpeciesIds]),
        ],
      };
    }
    const known = input.speciesId ? [input.speciesId, ...household] : household;
    const owned = mentioned.groupSpeciesIds.filter((id) => known.includes(id));
    return {
      speciesIds: [
        ...mentioned.speciesIds,
        ...(owned.length > 0 ? owned : mentioned.groupSpeciesIds),
      ],
      likelySpeciesIds: [],
    };
  }

  private async citedSpeciesNames(
    citations: Array<{ scope?: Record<string, unknown> }>,
  ): Promise<string[]> {
    const ids = new Set(
      citations.flatMap((citation) =>
        Array.isArray(citation.scope?.speciesIds)
          ? citation.scope.speciesIds
          : [],
      ),
    );
    return this.speciesNames([...ids]);
  }

  private async speciesNames(ids: unknown[]): Promise<string[]> {
    if (ids.length === 0) return [];
    return (await this.catalog.listSpecies())
      .filter((item) => ids.includes(item.speciesId))
      .map((item) => item.name);
  }

  private async resolveRequestedLocation(input: {
    question: string;
    householdProvinceCode: string;
    householdCommuneCode: string;
  }): Promise<{
    provinceCode: string;
    communeCode?: string;
    crossRegion: boolean;
    ambiguous: boolean;
    candidates?: string[];
  }> {
    let mentionedProvince: string | undefined;
    let mentionedCommune: string | undefined;
    if (typeof this.catalog.resolveLocationText === 'function') {
      try {
        const resolved = await this.catalog.resolveLocationText(input.question);
        if (resolved.ambiguous) {
          return {
            provinceCode: input.householdProvinceCode,
            communeCode: input.householdCommuneCode,
            crossRegion: false,
            ambiguous: true,
            ...(resolved.candidates.length > 0
              ? {
                  candidates: resolved.candidates.map(
                    (candidate) => candidate.label,
                  ),
                }
              : {}),
          };
        }
        if (resolved.match) {
          mentionedProvince = resolved.match.provinceCode;
          mentionedCommune = resolved.match.communeCode;
        }
      } catch {
        // Location resolution is best-effort; fall back to household location.
      }
    }
    if (
      !mentionedProvince &&
      typeof this.catalog.resolveProvinceMentions === 'function'
    ) {
      try {
        const mentions = await this.catalog.resolveProvinceMentions(
          input.question,
        );
        if (mentions.length === 1) {
          mentionedProvince = mentions[0]?.provinceCode;
        } else if (
          mentions.length > 1 &&
          !mentions.some(
            (mention) => mention.provinceCode === input.householdProvinceCode,
          )
        ) {
          return {
            provinceCode: input.householdProvinceCode,
            communeCode: input.householdCommuneCode,
            crossRegion: true,
            ambiguous: true,
            candidates: mentions.map(
              (mention) => `${mention.provinceName} (${mention.provinceCode})`,
            ),
          };
        }
      } catch {
        // Location resolution is best-effort; fall back to household location.
      }
    }
    const provinceCode = mentionedProvince ?? input.householdProvinceCode;
    const crossRegion = provinceCode !== input.householdProvinceCode;
    const communeCode =
      mentionedCommune ??
      (crossRegion ? undefined : input.householdCommuneCode);
    return { provinceCode, communeCode, crossRegion, ambiguous: false };
  }

  private response(
    saved: { answerLog: { id: string } },
    conversationId: string,
    answer: AdvisoryAnswer,
  ) {
    return {
      conversationId,
      answerId: saved.answerLog.id,
      answer: {
        text: answer.text,
        answerKind: answer.answerKind,
        citations: answer.citations,
        modelVersion: answer.modelVersion,
        promptVersion: answer.promptVersion,
        kbVersion: answer.kbVersion,
        ...(answer.quota ? { quota: answer.quota } : {}),
      },
    };
  }
}

function knowledgeScopeNotice(
  citations: Array<{ scope?: Record<string, unknown> }>,
  requestedProvinceCode?: string,
  householdProvinceCode?: string,
): string | null {
  if (citations.length === 0) return null;
  const labels = new Set<string>();
  let nationalOnly = true;
  let hasScope = false;
  for (const citation of citations) {
    if (!citation.scope) continue;
    hasScope = true;
    if (!isNationalScope(citation.scope)) nationalOnly = false;
    labels.add(describeKnowledgeScope(citation.scope));
  }
  if (!hasScope || labels.size === 0) return null;
  const parts = [...labels];
  if (nationalOnly && requestedProvinceCode) {
    const area =
      householdProvinceCode && requestedProvinceCode !== householdProvinceCode
        ? `khu vực bạn hỏi (mã tỉnh ${requestedProvinceCode})`
        : `vùng mình (mã tỉnh ${requestedProvinceCode})`;
    parts.push(`Đây là hướng dẫn chung, chưa có hướng dẫn riêng cho ${area}.`);
  }
  return parts.join('; ');
}

const WEATHER_QUESTION_FRAME =
  /\b(?:thoi tiet|du bao|thoi diem|thoi gian|hom nay|hom qua|hom kia|ngay mai|ngay kia|ngay mot|tuan nay|tuan sau|tuan toi|tuan truoc|cuoi tuan|thu hai|thu ba|thu tu|thu nam|thu sau|thu bay|chu nhat|sang|trua|chieu|toi|dem|bay gio|hien tai|luc|khi|ngay|tuan|thang|nam|nay|moi|nua|sau|truoc|qua|kia|mot|tai|o|cho|khu vuc|noi|day|nha|minh|ban|ho|co|khong|la|se|sap|du dinh|the nao|ra sao|nhu the nao|bao nhieu|phai khong|a|nhe|vay|the|nao|ra|sao|bao|nhieu|mua|nang|mat|nong|lanh|ret|am|kho|to|nho|lon|it|manh|yeu|gio|kha nang|nhiet do|do am|khong khi|troi)\b/g;

/** Unknown words left after stripping the weather question frame name a place. */
function weatherQuestionHasPlaceName(question: string): boolean {
  return normalizeText(question)
    .replace(WEATHER_QUESTION_FRAME, ' ')
    .split(/[^a-z0-9]+/)
    .some((token) => token.length > 0 && !/^\d+$/.test(token));
}
