import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  serviceUnavailable,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import type { AsrResult, TtsOptions, TtsResult } from '../domain/ai.ports.js';
import type { ProviderProfile } from '../domain/ai-routing.types.js';
import { OpenAiCompatibleProvider } from './openai-compatible.provider.js';

/**
 * DeepSeek adapter: chat/vision use the OpenAI-compatible Chat Completions
 * API, while ASR/TTS use DeepSeek's tool endpoints (`/v1/tools/asr`,
 * `/v1/tools/tts`) instead of OpenAI's `/audio/*` endpoints.
 */
@Injectable()
export class DeepSeekProvider extends OpenAiCompatibleProvider {
  constructor(config: ConfigService, profile?: ProviderProfile) {
    super(config, profile);
  }

  /**
   * Suy luận trước khi hiểu ý, trả lời và chọn công cụ để điều phối đúng yêu cầu.
   * DeepSeek bỏ qua temperature khi bật thinking nên không gửi tham số đó.
   */
  protected override textChatOptions(): Record<string, unknown> {
    return { thinking: { type: 'enabled' } };
  }

  /**
   * Người dùng đang chờ ở bước này: mức mặc định (high) có câu nghĩ tới 5 giây
   * trong khi hạn là 6 giây.
   */
  protected override planOptions(): Record<string, unknown> {
    return { ...this.textChatOptions(), reasoning_effort: 'low' };
  }

  /** Ảnh dùng thinking disabled theo tài liệu DeepSeek. */
  protected override imageWebSearchOptions(): Record<string, unknown> | null {
    return {
      thinking: { type: 'disabled' },
      tools: [{ type: 'deepseek_web_search' }],
    };
  }

  /**
   * Web search cần thinking enabled để model chắc chắn gọi tool.
   * Keep the flag opt-in so existing deployments do not silently call the web.
   */
  protected override webSearchOptions(): Record<string, unknown> | null {
    const raw =
      this.config.get<string | boolean>('DEEPSEEK_WEB_SEARCH_ENABLED') ??
      process.env.DEEPSEEK_WEB_SEARCH_ENABLED;
    const enabled =
      raw === true ||
      (typeof raw === 'string' &&
        ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase()));
    if (!enabled) return null;
    return {
      thinking: { type: 'enabled' },
      tools: [{ type: 'deepseek_web_search' }, { type: 'deepseek_read_url' }],
    };
  }

  override async transcribe(audio: Buffer, mime: string): Promise<AsrResult> {
    const extension = audioExtension(mime);
    if (!extension) {
      throw unprocessable(
        'AI_INPUT_UNSUPPORTED',
        'DeepSeek ASR chỉ nhận audio 16-bit PCM WAV hoặc Ogg Opus.',
      );
    }
    const form = new FormData();
    const bytes = new Uint8Array(audio.byteLength);
    bytes.set(audio);
    form.append(
      'file',
      new Blob([bytes], { type: mime }),
      `audio.${extension}`,
    );

    let response: Response;
    try {
      response = await fetch(this.toolsUrl('/tools/asr'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(this.timeoutMs()),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw serviceUnavailable(
          'AI_TIMEOUT',
          'DeepSeek ASR phản hồi quá lâu.',
        );
      }
      throw serviceUnavailable(
        'AI_PROVIDER_UNAVAILABLE',
        'Không kết nối được DeepSeek ASR.',
      );
    }
    if (response.status === 429) {
      throw serviceUnavailable(
        'AI_RATE_LIMITED',
        'DeepSeek ASR đang giới hạn tần suất.',
      );
    }
    if (!response.ok) {
      const detail = await readErrorDetail(response);
      throw serviceUnavailable(
        'AI_PROVIDER_FAILED',
        `DeepSeek ASR trả lỗi ${response.status}${detail ? `: ${detail}` : ''}.`,
      );
    }

    const body = (await response.json()) as { text?: unknown };
    if (typeof body.text !== 'string') {
      throw unprocessable(
        'AI_INVALID_OUTPUT',
        'DeepSeek ASR không trả transcript.',
      );
    }
    return {
      transcript: body.text,
      modelVersion: this.profile?.asrModel ?? 'deepseek-asr',
      promptVersion: 'deepseek-asr.v1',
      provider: this.providerName(),
      ...(this.profile?.id ? { providerId: this.profile.id } : {}),
    };
  }

  override async synthesize(
    text: string,
    options?: TtsOptions,
  ): Promise<TtsResult> {
    const voice = options?.voice ?? 'stella';
    if (voice !== 'stella' && voice !== 'tide') {
      throw unprocessable(
        'AI_INPUT_UNSUPPORTED',
        'DeepSeek TTS chỉ hỗ trợ voice_id stella hoặc tide.',
      );
    }

    // DeepSeek TTS has no speed parameter; clients keep the domain validation
    // but the provider synthesizes at its native speed.
    let response: Response;
    try {
      response = await fetch(this.toolsUrl('/tools/tts'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text,
          voice_id: voice,
          format: 'wav',
        }),
        signal: AbortSignal.timeout(this.timeoutMs()),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw serviceUnavailable(
          'AI_TIMEOUT',
          'DeepSeek TTS phản hồi quá lâu.',
        );
      }
      throw serviceUnavailable(
        'AI_PROVIDER_UNAVAILABLE',
        'Không kết nối được DeepSeek TTS.',
      );
    }
    if (response.status === 429) {
      throw serviceUnavailable(
        'AI_RATE_LIMITED',
        'DeepSeek TTS đang giới hạn tần suất.',
      );
    }
    if (!response.ok) {
      const detail = await readErrorDetail(response);
      throw serviceUnavailable(
        'AI_PROVIDER_FAILED',
        `DeepSeek TTS trả lỗi ${response.status}${detail ? `: ${detail}` : ''}.`,
      );
    }

    const audio = Buffer.from(await response.arrayBuffer());
    return {
      audio,
      mime: response.headers.get('content-type') ?? 'audio/wav',
      modelVersion: this.profile?.ttsModel ?? 'deepseek-tts',
      promptVersion: 'deepseek-tts.v1',
      provider: this.providerName(),
      ...(this.profile?.id ? { providerId: this.profile.id } : {}),
    };
  }

  private toolsUrl(path: '/tools/asr' | '/tools/tts'): string {
    const base = this.baseUrl.replace(/\/+$/, '');
    return /\/v1$/i.test(base) ? `${base}${path}` : `${base}/v1${path}`;
  }
}

function audioExtension(mime: string): 'wav' | 'ogg' | undefined {
  const normalized = mime.toLowerCase();
  if (
    normalized.includes('wav') ||
    normalized.includes('wave') ||
    normalized.includes('x-wav')
  ) {
    return 'wav';
  }
  if (normalized.includes('ogg') || normalized.includes('opus')) {
    return 'ogg';
  }
  return undefined;
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: { message?: unknown };
    };
    if (typeof body.error?.message === 'string') {
      return body.error.message.slice(0, 200);
    }
  } catch {
    // Ignore non-JSON error bodies.
  }
  return '';
}
