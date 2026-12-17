export interface KnowledgeContext {
  id: string;
  version: number;
  title: string;
  summary: string;
  excerpt: string;
  kind: string;
}

export interface LlmAnswerInput {
  question: string;
  knowledge: KnowledgeContext[];
  location?: { provinceCode: string; communeCode: string };
}

export interface LlmAnswer {
  conclusion: string;
  steps: string[];
  citedKnowledgeIds: string[];
  modelVersion: string;
  promptVersion: string;
}

export interface ExtractedIntent {
  intent: string;
  slots: Record<string, unknown>;
  confidence: number;
  rawQuote?: string;
}

export interface IntentExtractionResult {
  items: ExtractedIntent[];
  modelVersion: string;
  promptVersion: string;
}

export interface VisionCandidate {
  label: string;
  confidence: number;
  observedSymptoms?: string[];
  profileId?: string;
}

export interface VisionImageInput {
  mediaId: string;
  mime: string;
  data: Buffer;
}

export interface VisionAnalysisInput {
  images: VisionImageInput[];
  speciesId?: string;
}

export interface VisionAnalysisResult {
  candidates: VisionCandidate[];
  modelVersion: string;
  providerAvailable: boolean;
}

export interface AsrResult {
  transcript: string;
  confidence: number;
  modelVersion: string;
}

export interface TtsResult {
  audio: Buffer;
  mime: string;
  modelVersion: string;
}

export interface LlmPort {
  generateAnswer(input: LlmAnswerInput): Promise<LlmAnswer>;
}

export interface IntentExtractionPort {
  extract(text: string): Promise<IntentExtractionResult>;
}

export interface VisionAnalyzerPort {
  analyze(input: VisionAnalysisInput): Promise<VisionAnalysisResult>;
}

export interface AsrPort {
  transcribe(audio: Buffer, mime: string): Promise<AsrResult>;
}

export interface TtsPort {
  synthesize(text: string): Promise<TtsResult>;
}

export interface AiProvider
  extends LlmPort,
    IntentExtractionPort,
    VisionAnalyzerPort,
    AsrPort,
    TtsPort {}
