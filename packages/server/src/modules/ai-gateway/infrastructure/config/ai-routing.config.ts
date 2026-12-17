import { Injectable } from '@nestjs/common';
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
  const timeoutMs = config.get<number>('AI_TIMEOUT_MS') ?? 12_000;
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

  return parseAiRoutingConfig({
    providers: [legacyProfile],
    routes: withPrimary(LEGACY_ROUTES, 'primary'),
  });
}

@Injectable()
export class AiRoutingConfigService {
  private readonly config: AiRoutingConfig;

  constructor(configService: ConfigService) {
    this.config = loadAiRoutingConfig(configService);
  }

  get routing(): AiRoutingConfig {
    return this.config;
  }
}
