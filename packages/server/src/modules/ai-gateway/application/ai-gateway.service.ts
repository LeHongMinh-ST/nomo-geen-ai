import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { serviceUnavailable } from '../../../shared/errors/domain-error.js';
import type {
  AsrResult,
  IntentExtractionResult,
  LlmAnswer,
  LlmAnswerInput,
  TtsResult,
  VisionAnalysisInput,
  VisionAnalysisResult,
} from '../domain/ai.ports.js';
import { LocalAiProvider } from '../infrastructure/local-ai.provider.js';
import { OpenAiCompatibleProvider } from '../infrastructure/openai-compatible.provider.js';

@Injectable()
export class AiGatewayService {
  private readonly provider: {
    generateAnswer: (input: LlmAnswerInput) => Promise<LlmAnswer>;
    extract: (text: string) => Promise<IntentExtractionResult>;
    analyze: (input: VisionAnalysisInput) => Promise<VisionAnalysisResult>;
    transcribe: (audio: Buffer, mime: string) => Promise<AsrResult>;
    synthesize: (text: string) => Promise<TtsResult>;
  };

  constructor(config: ConfigService) {
    this.provider =
      config.get<string>('AI_PROVIDER') === 'openai-compatible'
        ? new OpenAiCompatibleProvider(config)
        : new LocalAiProvider(config);
  }

  generateAnswer(input: LlmAnswerInput): Promise<LlmAnswer> {
    return this.provider.generateAnswer(input);
  }

  extract(text: string): Promise<IntentExtractionResult> {
    return this.provider.extract(text);
  }

  analyze(input: VisionAnalysisInput): Promise<VisionAnalysisResult> {
    if (this.provider instanceof LocalAiProvider) {
      return this.provider.analyze(input);
    }
    return this.provider.analyze(input);
  }

  transcribe(audio: Buffer, mime: string): Promise<AsrResult> {
    return this.provider.transcribe(audio, mime);
  }

  synthesize(text: string): Promise<TtsResult> {
    if (!text.trim()) {
      throw serviceUnavailable('AI_TTS_EMPTY', 'Không có nội dung để đọc.');
    }
    return this.provider.synthesize(text);
  }
}
