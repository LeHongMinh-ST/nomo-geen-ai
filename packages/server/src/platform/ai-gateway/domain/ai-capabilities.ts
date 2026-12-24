export const AI_CAPABILITIES = [
  'llm.answer',
  'intent.extract',
  'vision.analyze',
  'tool.plan',
  'embedding.document',
  'embedding.query',
  'rerank.search',
  'asr.transcribe',
  'tts.synthesize',
] as const;

export type AiCapability = (typeof AI_CAPABILITIES)[number];

export const AI_USE_CASES = [
  'assistant.answer',
  'diagnosis.vision',
  'capture.intent',
  'assistant.plan',
  'speech.asr',
  'speech.tts',
  'rag.embed.documents',
  'rag.embed.queries',
  'rag.rerank',
] as const;

export type AiUseCase = (typeof AI_USE_CASES)[number];

export const USE_CASE_CAPABILITY: Record<AiUseCase, AiCapability> = {
  'assistant.answer': 'llm.answer',
  'diagnosis.vision': 'vision.analyze',
  'capture.intent': 'intent.extract',
  'assistant.plan': 'tool.plan',
  'speech.asr': 'asr.transcribe',
  'speech.tts': 'tts.synthesize',
  'rag.embed.documents': 'embedding.document',
  'rag.embed.queries': 'embedding.query',
  'rag.rerank': 'rerank.search',
};

export const PROVIDER_KINDS = [
  'local',
  'openai-compatible',
  'deepseek',
  'voyage',
  'local-reranker',
  'onnx',
] as const;

export type ProviderKind = (typeof PROVIDER_KINDS)[number];
