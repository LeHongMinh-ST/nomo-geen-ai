import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  serviceUnavailable,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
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

const answerSchema = z.object({
  conclusion: z.string(),
  steps: z.array(z.string()).max(3).default([]),
  citedKnowledgeIds: z.array(z.string()).default([]),
});

const intentSchema = z.object({
  items: z
    .array(
      z.object({
        intent: z.string(),
        slots: z.record(z.string(), z.unknown()).default({}),
        confidence: z.number().min(0).max(1),
        rawQuote: z.string().optional(),
      }),
    )
    .default([]),
});

const visionSchema = z.object({
  candidates: z
    .array(
      z.object({
        label: z.string(),
        confidence: z.number().min(0).max(1),
        observedSymptoms: z.array(z.string()).optional(),
        profileId: z.string().optional(),
      }),
    )
    .default([]),
});

interface ChatResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string } }>;
}

@Injectable()
export class OpenAiCompatibleProvider implements AiProvider {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(private readonly config: ConfigService) {
    const baseUrl = config.get<string>('AI_BASE_URL');
    const apiKey = config.get<string>('AI_API_KEY');
    if (!baseUrl || !apiKey) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        'AI_PROVIDER=openai-compatible cần AI_BASE_URL và AI_API_KEY.',
      );
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
  }

  async generateAnswer(input: LlmAnswerInput): Promise<LlmAnswer> {
    const knowledgeText = input.knowledge
      .map(
        (item) =>
          `[id=${item.id} version=${item.version}] ${item.title}\n${item.excerpt}`,
      )
      .join('\n\n');
    const promptVersion = 'openai-advisory.v1';
    const response = await this.chat({
      model: this.config.get<string>('AI_MODEL') ?? 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Bạn là trợ lý nông nghiệp. Chỉ dùng tri thức đã duyệt được cung cấp. Trả JSON: {"conclusion":string,"steps":string[],"citedKnowledgeIds":string[]}. Không bịa liều thuốc, không tự chọn nguồn ngoài danh sách.',
        },
        {
          role: 'user',
          content: `Câu hỏi: ${input.question}\n\nTri thức đã duyệt:\n${knowledgeText}`,
        },
      ],
    });
    const content = readContent(response);
    const parsed = answerSchema.safeParse(parseJson(content));
    if (!parsed.success) {
      throw unprocessable(
        'AI_INVALID_OUTPUT',
        'Phản hồi AI không đúng cấu trúc.',
        parsed.error.issues,
      );
    }
    return {
      ...parsed.data,
      modelVersion: response.model ?? this.modelName(),
      promptVersion,
    };
  }

  async extract(text: string): Promise<IntentExtractionResult> {
    const promptVersion = 'openai-intent.v1';
    const response = await this.chat({
      model: this.config.get<string>('AI_MODEL') ?? 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Trích xuất ý định nhập liệu nông trại. Chỉ dùng intent create_crop_planting, log_care_event hoặc unsafe_action. Trả JSON {"items":[{"intent":string,"slots":object,"confidence":number,"rawQuote":string}]}. Không bịa giá trị không có trong câu.',
        },
        { role: 'user', content: text },
      ],
    });
    const parsed = intentSchema.safeParse(parseJson(readContent(response)));
    if (!parsed.success) {
      throw unprocessable(
        'AI_INVALID_OUTPUT',
        'Phản hồi trích xuất ý định không đúng cấu trúc.',
        parsed.error.issues,
      );
    }
    return {
      items: parsed.data.items as ExtractedIntent[],
      modelVersion: response.model ?? this.modelName(),
      promptVersion,
    };
  }

  async analyze(input: VisionAnalysisInput): Promise<VisionAnalysisResult> {
    const content: Array<Record<string, unknown>> = [
      {
        type: 'text',
        text: 'Chẩn đoán sơ bộ sâu bệnh cây trồng từ ảnh. Chỉ trả nhãn/độ tin cậy, không đưa liều thuốc. Trả JSON {"candidates":[{"label":string,"confidence":number,"observedSymptoms":string[]}]}.',
      },
      ...input.images.map((image) => ({
        type: 'image_url',
        image_url: {
          url: `data:${image.mime};base64,${image.data.toString('base64')}`,
        },
      })),
    ];
    const response = await this.chat({
      model: this.config.get<string>('AI_VISION_MODEL') ?? 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content }],
    });
    const parsed = visionSchema.safeParse(parseJson(readContent(response)));
    if (!parsed.success) {
      throw unprocessable(
        'AI_INVALID_OUTPUT',
        'Phản hồi chẩn đoán không đúng cấu trúc.',
        parsed.error.issues,
      );
    }
    return {
      candidates: parsed.data.candidates,
      modelVersion: response.model ?? this.visionModelName(),
      providerAvailable: true,
    };
  }

  async transcribe(audio: Buffer, mime: string): Promise<AsrResult> {
    const form = new FormData();
    const bytes = new Uint8Array(audio.byteLength);
    bytes.set(audio);
    form.append('file', new Blob([bytes], { type: mime }), 'audio');
    form.append(
      'model',
      this.config.get<string>('AI_ASR_MODEL') ?? 'whisper-1',
    );
    const response = await fetch(`${this.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs()),
    });
    if (!response.ok) {
      throw serviceUnavailable(
        'AI_ASR_FAILED',
        `Dịch vụ ASR trả lỗi ${response.status}.`,
      );
    }
    const body = (await response.json()) as { text?: unknown; model?: unknown };
    if (typeof body.text !== 'string') {
      throw unprocessable('AI_INVALID_OUTPUT', 'ASR không trả transcript.');
    }
    return {
      transcript: body.text,
      confidence: 0.8,
      modelVersion:
        typeof body.model === 'string' ? body.model : this.modelName(),
    };
  }

  async synthesize(text: string): Promise<TtsResult> {
    const response = await fetch(`${this.baseUrl}/audio/speech`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.config.get<string>('AI_TTS_MODEL') ?? 'tts-1',
        input: text,
        voice: 'alloy',
      }),
      signal: AbortSignal.timeout(this.timeoutMs()),
    });
    if (!response.ok) {
      throw serviceUnavailable(
        'AI_TTS_FAILED',
        `Dịch vụ TTS trả lỗi ${response.status}.`,
      );
    }
    const audio = Buffer.from(await response.arrayBuffer());
    return {
      audio,
      mime: response.headers.get('content-type') ?? 'audio/mpeg',
      modelVersion: this.config.get<string>('AI_TTS_MODEL') ?? 'tts-1',
    };
  }

  private modelName(): string {
    return this.config.get<string>('AI_MODEL') ?? 'openai-compatible';
  }

  private visionModelName(): string {
    return this.config.get<string>('AI_VISION_MODEL') ?? 'openai-compatible';
  }

  private timeoutMs(): number {
    return this.config.get<number>('AI_TIMEOUT_MS') ?? 12_000;
  }

  private async chat(body: Record<string, unknown>): Promise<ChatResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs()),
      });
      if (!response.ok) {
        throw serviceUnavailable(
          'AI_PROVIDER_FAILED',
          `Nhà cung cấp AI trả lỗi ${response.status}.`,
        );
      }
      return (await response.json()) as ChatResponse;
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw serviceUnavailable(
          'AI_PROVIDER_TIMEOUT',
          'Nhà cung cấp AI phản hồi quá lâu.',
        );
      }
      throw error;
    }
  }
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw unprocessable('AI_INVALID_OUTPUT', 'AI không trả JSON hợp lệ.');
  }
}

function readContent(response: ChatResponse): string {
  const content = response.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw unprocessable('AI_EMPTY_OUTPUT', 'AI không trả nội dung.');
  }
  return content;
}
