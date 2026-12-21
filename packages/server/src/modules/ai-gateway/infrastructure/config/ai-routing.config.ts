import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AiRoutingConfig,
  ProviderProfile,
  RouteTable,
} from '../../domain/ai-routing.types.js';
import { parseAiRoutingConfig } from './ai-routing.schema.js';

const LEGACY_ROUTES: RouteTable = {
  'assistant.answer': { primary: 'primary' },
  'diagnosis.vision': { primary: 'primary' },
  'capture.intent': { primary: 'primary' },
  'speech.asr': { primary: 'primary' },
  'speech.tts': { primary: 'primary' },
};

function withPrimary(route: RouteTable, providerId: string): RouteTable {
  return Object.fromEntries(
    Object.entries(route).map(([useCase, config]) => [
      useCase,
      { ...config, primary: providerId },
    ]),
  ) as RouteTable;
}

export function loadAiRoutingConfig(config: ConfigService): AiRoutingConfig {
  const rawJson = config.get<string>('AI_ROUTING_JSON');
  if (rawJson?.trim()) {
    try {
      return parseAiRoutingConfig(JSON.parse(rawJson));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`AI_ROUTING_JSON không hợp lệ: ${reason}`);
    }
  }

  const provider = config.get<string>('AI_PROVIDER') ?? 'local';
  const timeoutMs = readNumber(config.get('AI_TIMEOUT_MS'), 12_000);
  const isOpenAi = provider === 'openai-compatible';
  const isDeepSeek = provider === 'deepseek';
  const usesRemoteProvider = isOpenAi || isDeepSeek;
  const model =
    config.get<string>('AI_MODEL') ??
    (isDeepSeek
      ? 'deepseek-flash'
      : isOpenAi
        ? 'gpt-4o-mini'
        : 'local-extractive-v1');
  const visionModel =
    config.get<string>('AI_VISION_MODEL') ??
    (usesRemoteProvider ? model : 'local-vision-v1');
  const asrModel =
    config.get<string>('AI_ASR_MODEL') ??
    (isDeepSeek ? 'deepseek-asr' : 'whisper-1');
  const ttsModel =
    config.get<string>('AI_TTS_MODEL') ??
    (isDeepSeek ? 'deepseek-tts' : 'tts-1');

  const legacyProfile: ProviderProfile = usesRemoteProvider
    ? {
        id: 'primary',
        kind: isDeepSeek ? 'deepseek' : 'openai-compatible',
        baseUrlEnv: 'AI_BASE_URL',
        apiKeyEnv: 'AI_API_KEY',
        model,
        visionModel,
        asrModel,
        ttsModel,
        capabilities: [
          'llm.answer',
          'intent.extract',
          'vision.analyze',
          'asr.transcribe',
          'tts.synthesize',
        ],
        limits: { timeoutMs },
      }
    : {
        id: 'primary',
        kind: 'local',
        model,
        visionModel,
        capabilities: [
          'llm.answer',
          'intent.extract',
          'vision.analyze',
          'asr.transcribe',
          'tts.synthesize',
        ],
        limits: { timeoutMs },
      };

  const providers: ProviderProfile[] = [legacyProfile];
  const routes = withPrimary(LEGACY_ROUTES, 'primary');
  const rawEmbeddingProvider = config.get<string>('AI_EMBEDDING_PROVIDER');
  const embeddingKind = rawEmbeddingProvider?.trim().toLowerCase();
  if (
    embeddingKind &&
    embeddingKind !== 'voyage' &&
    embeddingKind !== 'openai-compatible'
  ) {
    throw new Error(
      `AI_EMBEDDING_PROVIDER không hợp lệ: ${rawEmbeddingProvider}. Chỉ hỗ trợ voyage hoặc openai-compatible.`,
    );
  }
  if (embeddingKind === 'voyage' || embeddingKind === 'openai-compatible') {
    const dimension = readEmbeddingDimension(
      config.get('AI_EMBEDDING_DIMENSION'),
    );
    const embeddingModel =
      config.get<string>('AI_EMBEDDING_MODEL') ??
      (embeddingKind === 'voyage' ? 'voyage-3' : 'text-embedding-3-small');
    providers.push({
      id: 'embedding',
      kind: embeddingKind,
      baseUrlEnv: 'AI_EMBEDDING_BASE_URL',
      apiKeyEnv: 'AI_EMBEDDING_API_KEY',
      model: embeddingModel,
      capabilities: ['embedding.document', 'embedding.query'],
      limits: { timeoutMs, maxBatchSize: 64 },
      embedding: {
        dimension,
        normalized: readBooleanOption(
          config.get('AI_EMBEDDING_NORMALIZED'),
          true,
          'AI_EMBEDDING_NORMALIZED',
        ),
        inputTypeAware: readBooleanOption(
          config.get('AI_EMBEDDING_INPUT_TYPE_AWARE'),
          embeddingKind === 'voyage',
          'AI_EMBEDDING_INPUT_TYPE_AWARE',
        ),
        version: config.get<string>('AI_EMBEDDING_VERSION') ?? '1',
      },
    });
    routes['rag.embed.documents'] = { primary: 'embedding', timeoutMs };
    routes['rag.embed.queries'] = { primary: 'embedding', timeoutMs };
  }

  return parseAiRoutingConfig({ providers, routes });
}

@Injectable()
export class AiRoutingConfigService {
  private readonly logger = new Logger(AiRoutingConfigService.name);
  private readonly config: AiRoutingConfig;

  constructor(configService: ConfigService) {
    this.config = loadAiRoutingConfig(configService);
    if (!process.env.VITEST && !hasEmbeddingRoutes(this.config)) {
      this.logger.warn(
        'Embedding route chưa cấu hình (rag.embed.documents/rag.embed.queries); RAG sẽ dùng lexical fallback (configured=false).',
      );
    }
  }

  get routing(): AiRoutingConfig {
    return this.config;
  }
}

function readNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function readEmbeddingDimension(value: unknown): number {
  if (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return 1024;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(
      `AI_EMBEDDING_DIMENSION không hợp lệ: ${String(value)} (cần số nguyên dương, RAG yêu cầu 1024).`,
    );
  }
  return parsed;
}

function readBooleanOption(
  value: unknown,
  fallback: boolean,
  name: string,
): boolean {
  if (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    return fallback;
  }
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  throw new Error(
    `${name} không hợp lệ: ${String(value)} (chỉ nhận true/false).`,
  );
}

export function hasEmbeddingRoutes(config: AiRoutingConfig): boolean {
  return Boolean(
    config.routes['rag.embed.documents'] && config.routes['rag.embed.queries'],
  );
}
