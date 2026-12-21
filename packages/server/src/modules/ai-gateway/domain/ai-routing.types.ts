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
  preprocessVersion?: string;
  inputSize?: number;
  maxConcurrency?: number;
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
}

export interface AiCallUsage {
  inputTokens?: number;
  outputTokens?: number;
}
