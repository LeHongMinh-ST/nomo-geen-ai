import type {
  AsrResult,
  ConversationTurn,
  EmbeddingInput,
  EmbeddingResult,
  IntentExtractionResult,
  LlmAnswer,
  LlmAnswerInput,
  OnAnswerDraft,
  RerankInput,
  RerankResult,
  ToolPlan,
  ToolPlanInput,
  TtsOptions,
  TtsResult,
  VisionAnalysisInput,
  VisionAnalysisResult,
  WebImageSearchInput,
  WebImageSearchResult,
} from './ai.ports.js';
import type { AiCallContext } from './ai-routing.types.js';

/**
 * Adapter nội bộ của AI Gateway. Không expose type này ra domain/application.
 * Mỗi adapter chỉ cần triển khai các method tương ứng capability được khai báo.
 */
export interface ProviderAdapter {
  supportsWebSearch?(): boolean;
  generateAnswer?(
    input: LlmAnswerInput,
    context?: AiCallContext,
    onDraft?: OnAnswerDraft,
  ): Promise<LlmAnswer>;
  extract?(
    text: string,
    context?: AiCallContext,
    history?: ConversationTurn[],
  ): Promise<IntentExtractionResult>;
  analyze?(
    input: VisionAnalysisInput,
    context?: AiCallContext,
  ): Promise<VisionAnalysisResult>;
  transcribe?(
    audio: Buffer,
    mime: string,
    context?: AiCallContext,
  ): Promise<AsrResult>;
  synthesize?(
    text: string,
    options?: TtsOptions,
    context?: AiCallContext,
  ): Promise<TtsResult>;
  embed?(
    input: EmbeddingInput,
    context?: AiCallContext,
  ): Promise<EmbeddingResult>;
  rerank?(input: RerankInput, context?: AiCallContext): Promise<RerankResult>;
  plan?(input: ToolPlanInput, context?: AiCallContext): Promise<ToolPlan>;
  webImageSearch?(
    input: WebImageSearchInput,
    context?: AiCallContext,
  ): Promise<WebImageSearchResult>;
}
