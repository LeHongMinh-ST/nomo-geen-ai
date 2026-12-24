import { Injectable } from '@nestjs/common';
import { serviceUnavailable } from '../../../shared/errors/domain-error.js';
import type {
  AsrPort,
  AsrResult,
  ConversationTurn,
  EmbeddingInput,
  EmbeddingPort,
  EmbeddingResult,
  IntentExtractionPort,
  IntentExtractionResult,
  LlmAnswer,
  LlmAnswerInput,
  LlmPort,
  OnAnswerDraft,
  RerankerPort,
  RerankInput,
  RerankResult,
  ToolPlan,
  ToolPlanInput,
  ToolPlannerPort,
  TtsOptions,
  TtsPort,
  TtsResult,
  VisionAnalysisInput,
  VisionAnalysisResult,
  VisionAnalyzerPort,
  WebImageSearchInput,
  WebImageSearchResult,
} from '../domain/ai.ports.js';
import type { AiCallContext } from '../domain/ai-routing.types.js';
import { guardEditCommands } from '../domain/edit-command-guard.js';
import { guardHarvestReports } from '../domain/harvest-guard.js';
import { guardNotDone } from '../domain/not-done-guard.js';
import { ModelRouterService } from './model-router.service.js';

@Injectable()
export class AiGatewayService
  implements
    LlmPort,
    IntentExtractionPort,
    VisionAnalyzerPort,
    EmbeddingPort,
    RerankerPort,
    AsrPort,
    TtsPort,
    ToolPlannerPort
{
  constructor(private readonly router: ModelRouterService) {}

  supportsWebSearch(): boolean {
    return this.router.supportsWebSearch('assistant.answer');
  }

  generateAnswer(
    input: LlmAnswerInput,
    context?: AiCallContext,
    onDraft?: OnAnswerDraft,
  ): Promise<LlmAnswer> {
    return this.router.execute({
      useCase: 'assistant.answer',
      context,
      invoke: (adapter) => {
        if (!adapter.generateAnswer) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ llm.answer.',
          );
        }
        return adapter.generateAnswer(input, context, onDraft);
      },
      metaOf: (result) => ({
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
        usage: result.usage,
      }),
    });
  }

  async extract(
    text: string,
    context?: AiCallContext,
    history?: ConversationTurn[],
  ): Promise<IntentExtractionResult> {
    const result = await this.router.execute({
      useCase: 'capture.intent',
      context,
      invoke: (adapter) => {
        if (!adapter.extract) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ intent.extract.',
          );
        }
        return adapter.extract(text, context, history);
      },
      metaOf: (result) => ({
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
        usage: result.usage,
      }),
    });
    return guardNotDone(
      text,
      guardHarvestReports(text, guardEditCommands(text, result)),
    );
  }

  isConfigured(): boolean {
    return this.router.hasRoute('assistant.plan');
  }

  plan(input: ToolPlanInput, context?: AiCallContext): Promise<ToolPlan> {
    return this.router.execute({
      useCase: 'assistant.plan',
      context,
      invoke: (adapter) => {
        if (!adapter.plan) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ tool.plan.',
          );
        }
        return adapter.plan(input, context);
      },
      metaOf: (result) => ({
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
        usage: result.usage,
      }),
    });
  }

  webImageSearch(
    input: WebImageSearchInput,
    context?: AiCallContext,
  ): Promise<WebImageSearchResult> {
    return this.router.execute({
      useCase: 'assistant.answer',
      context,
      invoke: (adapter) => {
        if (!adapter.webImageSearch) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ tìm kiếm ảnh trên web.',
          );
        }
        return adapter.webImageSearch(input, context);
      },
      metaOf: (result) => ({
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
        usage: result.usage,
      }),
    });
  }

  analyze(
    input: VisionAnalysisInput,
    context?: AiCallContext,
  ): Promise<VisionAnalysisResult> {
    return this.router.execute({
      useCase: 'diagnosis.vision',
      context,
      invoke: (adapter) => {
        if (!adapter.analyze) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ vision.analyze.',
          );
        }
        return adapter.analyze(input, context);
      },
      shouldFallbackOnResult: (result, profile) =>
        profile.kind === 'onnx' &&
        result.needsRetake === true &&
        (result.retakeReason === 'LOW_CONFIDENCE' ||
          result.retakeReason === 'NO_CATALOG_MATCH' ||
          result.retakeReason === 'SPECIES_UNKNOWN'),
      metaOf: (result) => ({
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
        usage: result.usage,
      }),
    });
  }

  embed(
    input: EmbeddingInput,
    context?: AiCallContext,
  ): Promise<EmbeddingResult> {
    return this.router.execute({
      useCase:
        input.purpose === 'query' ? 'rag.embed.queries' : 'rag.embed.documents',
      context,
      invoke: (adapter) => {
        if (!adapter.embed) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ embedding.',
          );
        }
        return adapter.embed(input, context);
      },
      metaOf: (result) => ({
        model: result.descriptor.model,
        modelVersion: result.descriptor.model,
        usage:
          result.usage?.tokens !== undefined
            ? { inputTokens: result.usage.tokens }
            : undefined,
      }),
    });
  }

  rerank(input: RerankInput, context?: AiCallContext): Promise<RerankResult> {
    return this.router.execute({
      useCase: 'rag.rerank',
      context,
      invoke: (adapter) => {
        if (!adapter.rerank) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ rerank.',
          );
        }
        return adapter.rerank(input, context);
      },
      metaOf: (result) => ({
        modelVersion: result.modelVersion,
        provider: result.provider,
      }),
    });
  }

  transcribe(
    audio: Buffer,
    mime: string,
    context?: AiCallContext,
  ): Promise<AsrResult> {
    return this.router.execute({
      useCase: 'speech.asr',
      context,
      invoke: (adapter) => {
        if (!adapter.transcribe) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ asr.transcribe.',
          );
        }
        return adapter.transcribe(audio, mime, context);
      },
      metaOf: (result) => ({
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
        usage: result.usage,
      }),
    });
  }

  synthesize(
    text: string,
    options?: TtsOptions,
    context?: AiCallContext,
  ): Promise<TtsResult> {
    if (!text.trim()) {
      throw serviceUnavailable('AI_TTS_EMPTY', 'Không có nội dung để đọc.');
    }
    return this.router.execute({
      useCase: 'speech.tts',
      context,
      invoke: (adapter) => {
        if (!adapter.synthesize) {
          throw serviceUnavailable(
            'AI_CAPABILITY_UNSUPPORTED',
            'Provider không hỗ trợ tts.synthesize.',
          );
        }
        return adapter.synthesize(text, options, context);
      },
      metaOf: (result) => ({
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
        usage: result.usage,
      }),
    });
  }
}
