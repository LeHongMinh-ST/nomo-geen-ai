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
  const model =
    config.get<string>('AI_MODEL') ??
    (isOpenAi ? 'gpt-4o-mini' : 'local-extractive-v1');
  const visionModel =
    config.get<string>('AI_VISION_MODEL') ??
    (isOpenAi ? model : 'local-vision-v1');
  const asrModel = config.get<string>('AI_ASR_MODEL') ?? 'whisper-1';
  const ttsModel = config.get<string>('AI_TTS_MODEL') ?? 'tts-1';

  const legacyProfile: ProviderProfile = isOpenAi
    ? {
        id: 'primary',
        kind: 'openai-compatible',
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
  const embeddingKind = config.get<string>('AI_EMBEDDING_PROVIDER');
  if (embeddingKind === 'voyage' || embeddingKind === 'openai-compatible') {
    const dimension = readNumber(config.get('AI_EMBEDDING_DIMENSION'), 1024);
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
        normalized: readBoolean(config.get('AI_EMBEDDING_NORMALIZED'), true),
        inputTypeAware: readBoolean(
          config.get('AI_EMBEDDING_INPUT_TYPE_AWARE'),
          true,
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
        'Embedding route chưa cấu hình (rag.embed.documents/rag.embed.queries); RAG sẽ dùng lexical fallback.',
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

function readBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.toLowerCase() !== 'false';
  return fallback;
}

export function hasEmbeddingRoutes(config: AiRoutingConfig): boolean {
  return Boolean(
    config.routes['rag.embed.documents'] && config.routes['rag.embed.queries'],
  );
}
