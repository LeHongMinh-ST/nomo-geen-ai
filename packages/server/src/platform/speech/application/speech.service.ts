import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import {
  badRequest,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { sha256Hex } from '../../../shared/text/text.util.js';
import type { AsrPort, TtsPort } from '../../ai-gateway/domain/ai.ports.js';
import { ASR_PORT, TTS_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import { AiRoutingConfigService } from '../../ai-gateway/infrastructure/config/ai-routing.config.js';
import { MediaService } from '../../media-assets/application/media.service.js';
import {
  assertAudioPurpose,
  assertVietnameseTranscript,
  normalizeTtsRequest,
  ttsCacheKey,
} from '../domain/speech-policy.js';
import { type SpeechMeta, TtsCacheService } from './tts-cache.service.js';

interface AudioAsset {
  mediaId: string;
  purpose: string;
  mime: string;
  sizeBytes: number;
  ttlAt: Date | null;
}

interface Actor {
  householdId: string;
}

const DEFAULT_TTS_MAX_CHARS = 4_000;
const DEFAULT_TTS_CACHE_TTL_HOURS = 24;
const MAX_ASR_AUDIO_BYTES = 2 * 1024 * 1024;

@Injectable()
export class SpeechService {
  private readonly logger = new Logger(SpeechService.name);

  constructor(
    @Inject(ASR_PORT) private readonly asr: AsrPort,
    @Inject(TTS_PORT) private readonly tts: TtsPort,
    private readonly media: MediaService,
    private readonly cache: TtsCacheService,
    private readonly config: ConfigService,
    private readonly routing: AiRoutingConfigService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  getAsrStatus() {
    const route = this.routing.routing.routes['speech.asr'];
    const provider = this.routing.routing.providers.find(
      (item) => item.id === route?.primary,
    );
    return {
      providerId: provider?.id ?? 'unknown',
      providerKind: provider?.kind ?? 'local',
      localFallback: provider?.kind === 'local',
      modelVersion: provider?.asrModel ?? provider?.model ?? 'unknown',
    };
  }

  getTtsStatus() {
    const route = this.routing.routing.routes['speech.tts'];
    const provider = this.routing.routing.providers.find(
      (item) => item.id === route?.primary,
    );
    const regionVoices = {
      bac: this.config.get<string>('AI_TTS_VOICE_BAC'),
      trung: this.config.get<string>('AI_TTS_VOICE_TRUNG'),
      nam: this.config.get<string>('AI_TTS_VOICE_NAM'),
    };
    return {
      providerId: provider?.id ?? 'unknown',
      providerKind: provider?.kind ?? 'local',
      localFallback: provider?.kind === 'local',
      modelVersion: provider?.ttsModel ?? provider?.model ?? 'unknown',
      ...(Object.values(regionVoices).some(Boolean) ? { regionVoices } : {}),
    };
  }

  async transcribeMedia(actor: Actor, mediaAssetId: string) {
    const startedAt = Date.now();
    const { asset, data } = await this.media.readForHousehold(
      actor.householdId,
      mediaAssetId,
    );
    assertAudioPurpose(asset.purpose);
    return this.runTranscription(
      actor.householdId,
      {
        mediaId: asset.id,
        purpose: asset.purpose,
        mime: asset.mime,
        sizeBytes: asset.sizeBytes,
        ttlAt: asset.ttlAt,
      },
      data,
      startedAt,
    );
  }

  async transcribeUpload(
    actor: Actor,
    file: { data: Buffer; mime: string; originalName?: string },
  ) {
    if (file.data.length > MAX_ASR_AUDIO_BYTES) {
      throw badRequest('AUDIO_TOO_LARGE', 'Tệp âm thanh tối đa 2 MB.');
    }
    const startedAt = Date.now();
    const asset = await this.media.upload(
      actor.householdId,
      'CAPTURE_AUDIO',
      file,
    );
    assertAudioPurpose(asset.purpose);
    return this.runTranscription(
      actor.householdId,
      {
        mediaId: asset.mediaId,
        purpose: asset.purpose,
        mime: asset.mime,
        sizeBytes: asset.sizeBytes,
        ttlAt: asset.ttlAt,
      },
      file.data,
      startedAt,
    );
  }

  async synthesize(
    actor: Actor,
    input: { text: string; voice?: string; speed?: number },
  ) {
    const startedAt = Date.now();
    const requestId = uuidv7();
    const maxChars =
      this.config.get<number>('SPEECH_TTS_MAX_CHARS') ?? DEFAULT_TTS_MAX_CHARS;
    // Giọng mặc định phải là giọng nhà cung cấp đang có (VieNeu local không có "alloy").
    const voice =
      input.voice?.trim() || this.config.get<string>('AI_TTS_VOICE_BAC');
    const { text, options } = normalizeTtsRequest(
      { ...input, ...(voice ? { voice } : {}) },
      maxChars,
    );
    const primaryProviderId =
      this.routing.routing.routes['speech.tts']?.primary;
    const cacheKey = sha256Hex(
      ttsCacheKey({
        householdId: actor.householdId,
        providerScope: this.providerScope(),
        text,
        options,
      }),
    );

    const cached = this.cache.get(cacheKey);
    if (cached) {
      const reused = await this.reuseCachedAudio(actor.householdId, cached);
      if (reused) {
        this.logTts(actor.householdId, requestId, startedAt, {
          mediaId: cached.mediaId,
          mime: reused.audio.mime,
          bytes: reused.audio.sizeBytes,
          textChars: text.length,
          cacheHit: true,
          meta: cached.meta,
        });
        return {
          audio: reused.audio,
          cached: true,
          meta: cached.meta,
        };
      }
      this.cache.delete(cacheKey);
    }

    const result = await this.tts.synthesize(text, options, {
      requestId,
      householdId: actor.householdId,
    });
    if (result.audio.length === 0) {
      throw unprocessable(
        'SPEECH_TTS_EMPTY_AUDIO',
        'Dịch vụ đọc văn bản không trả dữ liệu âm thanh.',
      );
    }
    const asset = await this.media.upload(actor.householdId, 'CAPTURE_AUDIO', {
      data: result.audio,
      mime: result.mime,
    });
    const signed = await this.media.getSignedUrl(
      actor.householdId,
      asset.mediaId,
    );
    const meta: SpeechMeta = {
      ...(result.provider ? { provider: result.provider } : {}),
      modelVersion: result.modelVersion,
      promptVersion: result.promptVersion,
    };
    const cacheTtlMs =
      (this.config.get<number>('SPEECH_TTS_CACHE_TTL_HOURS') ??
        DEFAULT_TTS_CACHE_TTL_HOURS) *
      60 *
      60 *
      1000;
    const mediaRemainingMs = asset.ttlAt
      ? asset.ttlAt.getTime() - this.clock.now().getTime()
      : cacheTtlMs;
    // Only cache audio served by the route's primary provider; fallback audio
    // must never be served later under the primary key after it recovers.
    if (primaryProviderId && result.providerId === primaryProviderId) {
      this.cache.set(
        cacheKey,
        { mediaId: asset.mediaId, meta },
        Math.min(cacheTtlMs, mediaRemainingMs),
      );
    }

    this.logTts(actor.householdId, requestId, startedAt, {
      mediaId: asset.mediaId,
      mime: asset.mime,
      bytes: asset.sizeBytes,
      textChars: text.length,
      cacheHit: false,
      meta,
    });
    return {
      audio: {
        mediaId: asset.mediaId,
        mime: asset.mime,
        sizeBytes: asset.sizeBytes,
        ttlAt: asset.ttlAt,
        url: signed.url,
        urlExpiresAt: signed.expiresAt,
      },
      cached: false,
      meta,
    };
  }

  private async runTranscription(
    householdId: string,
    asset: AudioAsset,
    data: Buffer,
    startedAt: number,
  ) {
    if (data.length > MAX_ASR_AUDIO_BYTES) {
      throw badRequest('AUDIO_TOO_LARGE', 'Tệp âm thanh tối đa 2 MB.');
    }
    const requestId = uuidv7();
    const result = await this.asr.transcribe(data, asset.mime, {
      requestId,
      householdId,
    });
    this.logEvent({
      event: 'speech.asr',
      requestId,
      householdId,
      mediaId: asset.mediaId,
      mime: asset.mime,
      sizeBytes: data.length,
      transcriptChars: result.transcript.length,
      ...(result.confidence !== undefined
        ? { confidence: result.confidence }
        : {}),
      provider: result.provider ?? null,
      modelVersion: result.modelVersion,
      promptVersion: result.promptVersion,
      latencyMs: Date.now() - startedAt,
    });
    assertVietnameseTranscript(result.transcript);
    return {
      transcript: result.transcript,
      ...(result.confidence !== undefined
        ? { confidence: result.confidence }
        : {}),
      meta: {
        ...(result.provider ? { provider: result.provider } : {}),
        modelVersion: result.modelVersion,
        promptVersion: result.promptVersion,
      },
      media: {
        mediaId: asset.mediaId,
        purpose: asset.purpose,
        mime: asset.mime,
        sizeBytes: asset.sizeBytes,
        ttlAt: asset.ttlAt,
      },
    };
  }

  private async reuseCachedAudio(
    householdId: string,
    cached: { mediaId: string; meta: SpeechMeta },
  ) {
    try {
      const asset = await this.media.getAsset(householdId, cached.mediaId);
      if (asset.status !== 'READY') return undefined;
      const signed = await this.media.getSignedUrl(householdId, cached.mediaId);
      return {
        audio: {
          mediaId: asset.mediaId,
          mime: asset.mime,
          sizeBytes: asset.sizeBytes,
          ttlAt: asset.ttlAt,
          url: signed.url,
          urlExpiresAt: signed.expiresAt,
        },
      };
    } catch {
      return undefined;
    }
  }

  private providerScope(): string {
    const route = this.routing.routing.routes['speech.tts'];
    if (!route) return 'unconfigured';
    const profile = this.routing.routing.providers.find(
      (item) => item.id === route.primary,
    );
    return `${route.primary}:${profile?.ttsModel ?? profile?.model ?? ''}`;
  }

  private logTts(
    householdId: string,
    requestId: string,
    startedAt: number,
    info: {
      mediaId: string;
      mime: string;
      bytes: number;
      textChars: number;
      cacheHit: boolean;
      meta: SpeechMeta;
    },
  ): void {
    this.logEvent({
      event: 'speech.tts',
      requestId,
      householdId,
      mediaId: info.mediaId,
      mime: info.mime,
      sizeBytes: info.bytes,
      textChars: info.textChars,
      cacheHit: info.cacheHit,
      provider: info.meta.provider ?? null,
      modelVersion: info.meta.modelVersion,
      promptVersion: info.meta.promptVersion,
      latencyMs: Date.now() - startedAt,
    });
  }

  private logEvent(payload: Record<string, unknown>): void {
    // Metadata only: never raw audio, transcript/text or other user content.
    this.logger.log(JSON.stringify(payload));
  }
}
