import type { AnswerKind } from '@prisma/client';
import type {
  EmbeddingDescriptor,
  EmbeddingPurpose,
} from '../../../shared/vector/embedding.types.js';
import type { AiCallContext } from './ai-routing.types.js';
import type { IntentMode } from './intent.js';

export type {
  EmbeddingDescriptor,
  EmbeddingPurpose,
} from '../../../shared/vector/embedding.types.js';

export interface LlmUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
}

export interface ModelMeta {
  provider?: string;
  providerId?: string;
  modelVersion: string;
  promptVersion: string;
  usage?: LlmUsage;
}

export interface KnowledgeContext {
  id: string;
  version: number;
  title: string;
  summary: string;
  excerpt: string;
  kind: string;
  chunkId?: string;
}

export interface WebCitation {
  url: string;
  title: string;
}

export interface LlmAnswerInput {
  question: string;
  knowledge: KnowledgeContext[];
  location?: { provinceCode: string; communeCode: string };
  context?: Record<string, unknown>;
  /** Authorise the provider to use its server-side web tools for this call. */
  webSearch?: boolean;
}

export interface LlmAnswer extends ModelMeta {
  conclusion: string;
  steps: string[];
  citedKnowledgeIds: string[];
  citedChunkIds?: string[];
  /** URLs returned by the provider's web search tool; separate from approved knowledge. */
  webCitations?: WebCitation[];
  answerKind?: AnswerKind;
}

/** What a streaming answer has said so far. */
export type LlmAnswerDraft = Pick<
  LlmAnswer,
  'conclusion' | 'steps' | 'citedKnowledgeIds' | 'citedChunkIds'
>;

export type OnAnswerDraft = (draft: LlmAnswerDraft) => void;

export interface SlotProvenance {
  confidence: number;
  rawQuote: string;
}

export interface ExtractedIntent {
  intent: string;
  slots: Record<string, unknown>;
  /** Server-resolved production unit id; never supplied by the model. */
  unitId?: string;
  slotProvenance?: Record<string, SlotProvenance>;
  confidence: number;
  rawQuote?: string;
}

export interface IntentExtractionResult extends ModelMeta {
  mode: IntentMode;
  confidence: number;
  items: ExtractedIntent[];
  /** The question rewritten to stand on its own; only when history was given. */
  standaloneQuestion?: string;
}

export interface ConversationTurn {
  role: 'USER' | 'ASSISTANT';
  text: string;
}

export interface VisionCandidate {
  label: string;
  confidence: number;
  observedSymptoms?: string[];
  profileId?: string;
  severity?: string;
  qualityFlags?: string[];
}

export interface VisionCatalogEntry {
  profileId: string;
  label: string;
  scientificName?: string;
  symptomTags?: string[];
}

export interface VisionImageInput {
  mediaId: string;
  mime: string;
  data: Buffer;
}

export interface VisionAnalysisInput {
  images: VisionImageInput[];
  speciesId?: string;
  domain?: 'CROP' | 'LIVESTOCK' | 'AQUA';
  catalog?: VisionCatalogEntry[];
}

export interface WebImageSearchInput {
  images: VisionImageInput[];
  domain?: 'CROP' | 'LIVESTOCK' | 'AQUA';
}

export interface WebImageSearchResult extends ModelMeta {
  text: string;
  citations: WebCitation[];
}

/** Why a photo gave no approved match; only UNCLEAR is worth retaking. */
export const VISION_PHOTO_ISSUES = [
  'UNCLEAR',
  'NOT_SUBJECT',
  'OUT_OF_CATALOG',
] as const;
export type VisionPhotoIssue = (typeof VISION_PHOTO_ISSUES)[number];

/** What the model sees when no approved profile matches; never a treatment. */
export interface VisionObservation {
  /** What is in the photo, whatever the case was opened for. */
  subject?: 'CROP' | 'LIVESTOCK' | 'AQUA';
  seen: string;
  possibleCauses: string[];
}

export interface VisionAnalysisResult extends ModelMeta {
  candidates: VisionCandidate[];
  providerAvailable: boolean;
  needsRetake?: boolean;
  retakeReason?: string;
  photoIssue?: VisionPhotoIssue;
  observation?: VisionObservation;
}

export interface AsrResult extends ModelMeta {
  transcript: string;
  confidence?: number;
}

export interface TtsOptions {
  voice?: string;
  speed?: number;
}

export interface TtsResult extends ModelMeta {
  audio: Buffer;
  mime: string;
}

export interface EmbeddingInput {
  texts: string[];
  purpose: EmbeddingPurpose;
}

export interface EmbeddingResult {
  vectors: number[][];
  descriptor: EmbeddingDescriptor;
  usage?: { tokens?: number };
}

export interface RerankInput {
  query: string;
  documents: string[];
  topK?: number;
}

export interface RerankResult {
  scores: number[];
  indices: number[];
  provider?: string;
  modelVersion?: string;
}

export interface LlmPort {
  generateAnswer(
    input: LlmAnswerInput,
    context?: AiCallContext,
    /** Called with each longer draft; unchecked text, validate before showing. */
    onDraft?: OnAnswerDraft,
  ): Promise<LlmAnswer>;
  /** True when the active answer provider can use server-side web tools. */
  supportsWebSearch?(): boolean;
  /** Suggest species/signs from an image using provider-side web search. */
  webImageSearch?(
    input: WebImageSearchInput,
    context?: AiCallContext,
  ): Promise<WebImageSearchResult>;
}

export interface IntentExtractionPort {
  extract(
    text: string,
    context?: AiCallContext,
    history?: ConversationTurn[],
  ): Promise<IntentExtractionResult>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolPlanInput {
  vocabulary: string;
  user: string;
  tools: ToolDefinition[];
}

export interface ToolPlan extends ModelMeta {
  calls: Array<{ name: string; arguments: unknown }>;
}

export interface ToolPlannerPort {
  plan(input: ToolPlanInput, context?: AiCallContext): Promise<ToolPlan>;
  /** False when no `assistant.plan` route is configured in this process. */
  isConfigured?(): boolean;
}

export interface VisionAnalyzerPort {
  analyze(
    input: VisionAnalysisInput,
    context?: AiCallContext,
  ): Promise<VisionAnalysisResult>;
}

export interface AsrPort {
  transcribe(
    audio: Buffer,
    mime: string,
    context?: AiCallContext,
  ): Promise<AsrResult>;
}

export interface TtsPort {
  synthesize(
    text: string,
    options?: TtsOptions,
    context?: AiCallContext,
  ): Promise<TtsResult>;
}

export interface EmbeddingPort {
  embed(
    input: EmbeddingInput,
    context?: AiCallContext,
  ): Promise<EmbeddingResult>;
}

export interface RerankerPort {
  rerank(input: RerankInput, context?: AiCallContext): Promise<RerankResult>;
}

export interface AiProvider
  extends LlmPort,
    IntentExtractionPort,
    VisionAnalyzerPort,
    AsrPort,
    TtsPort {}
