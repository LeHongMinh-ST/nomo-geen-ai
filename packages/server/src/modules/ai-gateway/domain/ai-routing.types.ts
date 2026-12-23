import type {
  AiCapability,
  AiUseCase,
  ProviderKind,
} from './ai-capabilities.js';

export interface ProviderLimits {
  timeoutMs?: number;
  maxRetries?: number;
  maxImages?: number;
  maxInputTokens?: number;
  maxBatchSize?: number;
}

export interface ProviderEmbeddingConfig {
  dimension: number;
  normalized?: boolean;
  inputTypeAware?: boolean;
  version?: string;
}

export const ONNX_PREPROCESS_VERSIONS = ['onnx-vision.v1'] as const;
export type OnnxPreprocessVersion = (typeof ONNX_PREPROCESS_VERSIONS)[number];

export const ONNX_OUTPUT_TYPES = ['probabilities', 'logits'] as const;
export type OnnxOutputType = (typeof ONNX_OUTPUT_TYPES)[number];

export interface ProviderVisionThresholds {
  high: number;
  medium: number;
}

export interface ProviderProfile {
  id: string;
  kind: ProviderKind;
  baseUrlEnv?: string;
  apiKeyEnv?: string;
  modelPathEnv?: string;
  labelsPathEnv?: string;
  modelChecksumSha256?: string;
  model: string;
  visionModel?: string;
  asrModel?: string;
  ttsModel?: string;
  capabilities: AiCapability[];
  limits?: ProviderLimits;
  dataRegion?: string;
  supportsJsonSchema?: boolean;
  embedding?: ProviderEmbeddingConfig;
  thresholds?: ProviderVisionThresholds;
  preprocessVersion?: OnnxPreprocessVersion;
  outputType?: OnnxOutputType;
  inputSize?: number;
  maxConcurrency?: number;
  maxQueueSize?: number;
}

export interface RouteConfig {
  primary: string;
  fallback?: string[];
  promptVersion?: string;
  maxContextChunks?: number;
  timeoutMs?: number;
  maxRetries?: number;
  requireDataRegion?: string;
}

export type RouteTable = Partial<Record<AiUseCase, RouteConfig>>;

export interface AiRoutingConfig {
  providers: ProviderProfile[];
  routes: RouteTable;
}

export interface AiCallContext {
  requestId?: string;
  householdId?: string;
  conversationId?: string;
  diagnosisCaseId?: string;
  policyVersion?: string;
  kbVersion?: string;
}

export interface AiCallUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
}
