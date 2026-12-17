import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { serviceUnavailable } from '../../../shared/errors/domain-error.js';
import { normalizeText } from '../../../shared/utils/text.util.js';
import type {
  AiProvider,
  AsrResult,
  ExtractedIntent,
  IntentExtractionResult,
  LlmAnswer,
  LlmAnswerInput,
  TtsResult,
  VisionAnalysisInput,
  VisionAnalysisResult,
} from '../domain/ai.ports.js';
import type { ProviderProfile } from '../domain/ai-routing.types.js';

@Injectable()
export class LocalAiProvider implements AiProvider {
  constructor(
    private readonly config: ConfigService,
    private readonly profile?: ProviderProfile,
  ) {}

  async generateAnswer(input: LlmAnswerInput): Promise<LlmAnswer> {
    const selected = input.knowledge.slice(0, 3);
    const top = selected[0];
    if (!top) {
      return {
        conclusion: '',
        steps: [],
        citedKnowledgeIds: [],
        modelVersion: this.modelVersion(),
        promptVersion: 'local.v1',
      };
    }
    const lines = top.excerpt
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => Boolean(line) && line !== top.summary)
      .slice(0, 3);
    return {
      conclusion: `Theo tri thức đã duyệt “${top.title}”: ${top.summary}`,
      steps: lines,
      citedKnowledgeIds: selected.map((item) => item.id),
      modelVersion: this.modelVersion(),
      promptVersion: 'local.v1',
    };
  }

  async extract(text: string): Promise<IntentExtractionResult> {
    const normalized = normalizeText(text);
    const items: ExtractedIntent[] = [];

    const unsafePattern =
      /\b(phun thuoc|thuoc tru|thuoc bao ve|bon phan|tiem vac|vac xin|khang sinh|hoa chat)\b/;
    if (unsafePattern.test(normalized)) {
      items.push({
        intent: 'unsafe_action',
        slots: { rawText: text },
        confidence: 0.95,
        rawQuote: text,
      });
    }

    if (/\btrong\b/.test(normalized)) {
      const slots: Record<string, unknown> = { rawText: text };
      const area = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|met vuong|mét vuông)/i.exec(
        text,
      );
      if (area?.[1]) {
        slots.areaM2 = Number(area[1].replace(',', '.'));
      }
      const siteType = /(nha mang|nhà màng)/i.test(text)
        ? 'NHA_MANG'
        : /(luong|luống)/i.test(text)
          ? 'LUONG'
          : /(chau|chậu)/i.test(text)
            ? 'CHAU'
            : /(gian|giàn)/i.test(text)
              ? 'GIAN'
              : /(ruong|ruộng)/i.test(text)
                ? 'RUONG'
                : undefined;
      if (siteType) slots.siteType = siteType;
      items.push({
        intent: 'create_crop_planting',
        slots,
        confidence: 0.9,
        rawQuote: text,
      });
    }

    const careRules: Array<[RegExp, string]> = [
      [/\btuoi\b/, 'watering'],
      [/\b(lam co|nho co)\b/, 'weeding'],
      [/\btia\b/, 'pruning'],
      [/\bbat sau\b/, 'manual_pest_removal'],
      [/\b(quan sat|ghi chu)\b/, 'observation'],
    ];
    for (const [pattern, eventType] of careRules) {
      if (pattern.test(normalized)) {
        items.push({
          intent: 'log_care_event',
          slots: { eventType, rawText: text },
          confidence: 0.85,
          rawQuote: text,
        });
      }
    }

    return {
      items,
      modelVersion: this.modelVersion(),
      promptVersion: 'local-intent.v1',
    };
  }

  async analyze(input: VisionAnalysisInput): Promise<VisionAnalysisResult> {
    void input;
    return {
      candidates: [],
      modelVersion:
        this.profile?.visionModel ??
        this.profile?.model ??
        this.config.get<string>('AI_VISION_MODEL') ??
        'local-vision-v1',
      providerAvailable: false,
      needsRetake: false,
      promptVersion: 'local-vision.v1',
      provider: 'local',
    };
  }

  async transcribe(): Promise<AsrResult> {
    throw serviceUnavailable(
      'AI_PROVIDER_UNAVAILABLE',
      'Chưa cấu hình dịch vụ nhận dạng giọng nói.',
    );
  }

  async synthesize(): Promise<TtsResult> {
    throw serviceUnavailable(
      'AI_PROVIDER_UNAVAILABLE',
      'Chưa cấu hình dịch vụ đọc văn bản.',
    );
  }

  private modelVersion(): string {
    return (
      this.profile?.model ??
      this.config.get<string>('AI_MODEL') ??
      'local-extractive-v1'
    );
  }
}
