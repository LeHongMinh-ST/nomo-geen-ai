import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MediaAsset } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AsrPort,
  AsrResult,
  TtsPort,
  TtsResult,
} from '../../../ai-gateway/domain/ai.ports.js';
import { AiRoutingConfigService } from '../../../ai-gateway/infrastructure/config/ai-routing.config.js';
import { MediaService } from '../../../media-assets/application/media.service.js';
import type { MediaRepository } from '../../../media-assets/domain/media.repository.js';
import type { LocalMediaStorage } from '../../../media-assets/infrastructure/local-media.storage.js';
import { ttsCacheKey } from '../../domain/speech-policy.js';
import { SpeechService } from '../speech.service.js';
import { TtsCacheService } from '../tts-cache.service.js';

const HOUR_MS = 60 * 60 * 1000;
const WAV_AUDIO = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.from('SECRET_TTS_AUDIO'),
]);
const WEBM_AUDIO = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);

const FIXED_NOW_MS = Date.parse('2026-12-20T00:00:00.000Z');

function makeHarness(options?: {
  config?: Record<string, unknown>;
  asrResult?: Partial<AsrResult>;
  ttsResult?: Partial<TtsResult>;
}) {
  let clockMs = FIXED_NOW_MS;
  const clock = { now: () => new Date(clockMs) };
  const config = new ConfigService({
    AI_PROVIDER: 'local',
    MEDIA_AUDIO_TTL_HOURS: 48,
    SPEECH_TTS_MAX_CHARS: 4000,
    SPEECH_TTS_CACHE_TTL_HOURS: 1,
    MEDIA_MAX_AUDIO_BYTES: 10_485_760,
    ...options?.config,
  });
  const rows = new Map<string, MediaAsset>();
  const files = new Map<string, Buffer>();
  let seq = 0;
  const repo: MediaRepository = {
    async create(input) {
      seq += 1;
      const now = clock.now();
      const row = {
        id: `00000000-0000-7000-8000-${String(seq).padStart(12, '0')}`,
        ownerHouseholdId: input.ownerHouseholdId,
        purpose: input.purpose,
        mime: input.mime,
        sizeBytes: input.sizeBytes,
        checksum: input.checksum,
        storageKey: input.storageKey,
        originalName: input.originalName ?? null,
        status: input.status,
        ttlAt: input.ttlAt,
        createdAt: now,
        updatedAt: now,
      } as MediaAsset;
      rows.set(row.id, row);
      return row;
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async findExpiredReady() {
      return [];
    },
    async setStatus(id, status) {
      const row = rows.get(id);
      if (!row) throw new Error('missing row');
      const updated = { ...row, status } as MediaAsset;
      rows.set(id, updated);
      return updated;
    },
  };
  const storage = {
    async save(key: string, data: Buffer) {
      files.set(key, data);
    },
    async read(key: string) {
      const data = files.get(key);
      if (!data) throw new Error('missing file');
      return data;
    },
    async remove(key: string) {
      files.delete(key);
    },
  } as unknown as LocalMediaStorage;
  const media = new MediaService(repo, storage, config, clock);

  const asr = {
    transcribe: vi.fn().mockResolvedValue({
      transcript: 'Hôm nay trồng 2 luống cải ngọt',
      confidence: 0.91,
      modelVersion: 'asr-model',
      promptVersion: 'asr.v1',
      provider: 'test-provider',
      providerId: 'primary',
      ...options?.asrResult,
    }),
  } as unknown as AsrPort;
  const tts = {
    synthesize: vi.fn().mockResolvedValue({
      audio: WAV_AUDIO,
      mime: 'audio/wav',
      modelVersion: 'tts-model',
      promptVersion: 'tts.v1',
      provider: 'test-provider',
      providerId: 'primary',
      ...options?.ttsResult,
    }),
  } as unknown as TtsPort;

  const cache = new TtsCacheService(clock);
  const routing = new AiRoutingConfigService(config);
  const service = new SpeechService(
    asr,
    tts,
    media,
    cache,
    config,
    routing,
    clock,
  );
  return {
    service,
    media,
    asr: vi.mocked(asr.transcribe),
    tts: vi.mocked(tts.synthesize),
    clock,
    advanceMs: (ms: number) => {
      clockMs += ms;
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SpeechService ASR', () => {
  it('transcribes an uploaded audio file via media-assets with audio TTL', async () => {
    const { service, asr, clock } = makeHarness();
    const audio = Buffer.concat([WEBM_AUDIO, Buffer.from('fake-webm-audio')]);

    const result = await service.transcribeUpload(
      { householdId: 'household-1' },
      { data: audio, mime: 'audio/webm', originalName: 'voice.webm' },
    );

    expect(result.transcript).toBe('Hôm nay trồng 2 luống cải ngọt');
    expect(result.confidence).toBe(0.91);
    expect(result.meta).toEqual({
      provider: 'test-provider',
      modelVersion: 'asr-model',
      promptVersion: 'asr.v1',
    });
    expect(result.media.purpose).toBe('CAPTURE_AUDIO');
    expect(result.media.mime).toBe('audio/webm');
    expect(result.media.mediaId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    const ttlHours =
      ((result.media.ttlAt?.getTime() ?? 0) - clock.now().getTime()) / HOUR_MS;
    expect(ttlHours).toBeGreaterThan(47);
    expect(ttlHours).toBeLessThanOrEqual(48.1);
    expect(asr).toHaveBeenCalledWith(audio, 'audio/webm', {
      requestId: expect.any(String),
      householdId: 'household-1',
    });
  });

  it('transcribes an existing household mediaAssetId', async () => {
    const { service, media, asr } = makeHarness();
    const audio = Buffer.concat([WAV_AUDIO, Buffer.from('existing-audio')]);
    const uploaded = await media.upload('household-1', 'CAPTURE_AUDIO', {
      data: audio,
      mime: 'audio/wav',
    });

    const result = await service.transcribeMedia(
      { householdId: 'household-1' },
      uploaded.mediaId,
    );

    expect(result.transcript).toContain('luống cải ngọt');
    expect(result.media.mediaId).toBe(uploaded.mediaId);
    expect(result.media.ttlAt?.toISOString()).toBe(
      uploaded.ttlAt?.toISOString(),
    );
    expect(asr).toHaveBeenCalledWith(audio, 'audio/wav', {
      requestId: expect.any(String),
      householdId: 'household-1',
    });
  });

  it('rejects another household mediaAssetId with forbidden and does not call ASR', async () => {
    const { service, media, asr } = makeHarness();
    const uploaded = await media.upload('household-1', 'CAPTURE_AUDIO', {
      data: Buffer.concat([WEBM_AUDIO, Buffer.from('private-audio')]),
      mime: 'audio/webm',
    });

    await expect(
      service.transcribeMedia({ householdId: 'household-2' }, uploaded.mediaId),
    ).rejects.toMatchObject({ code: 'MEDIA_FORBIDDEN', httpStatus: 403 });
    expect(asr).not.toHaveBeenCalled();
  });

  it('rejects missing media and non-audio purpose', async () => {
    const { service, media, asr } = makeHarness();
    await expect(
      service.transcribeMedia(
        { householdId: 'household-1' },
        '00000000-0000-7000-8000-999999999999',
      ),
    ).rejects.toMatchObject({ code: 'MEDIA_NOT_FOUND', httpStatus: 404 });

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    const image = await media.upload('household-1', 'DIAGNOSIS_PHOTO', {
      data: png,
      mime: 'image/png',
    });
    await expect(
      service.transcribeMedia({ householdId: 'household-1' }, image.mediaId),
    ).rejects.toMatchObject({
      code: 'SPEECH_AUDIO_PURPOSE_INVALID',
      httpStatus: 400,
    });
    expect(asr).not.toHaveBeenCalled();
  });

  it('rejects audio files larger than 2 MB before calling ASR', async () => {
    const { service, asr, media } = makeHarness();
    const tooLarge = Buffer.concat([
      WEBM_AUDIO,
      Buffer.alloc(2 * 1024 * 1024 + 1),
    ]);
    const upload = vi.spyOn(media, 'upload');
    await expect(
      service.transcribeUpload(
        { householdId: 'household-1' },
        { data: tooLarge, mime: 'audio/webm' },
      ),
    ).rejects.toMatchObject({ code: 'AUDIO_TOO_LARGE', httpStatus: 400 });
    expect(upload).not.toHaveBeenCalled();
    expect(asr).not.toHaveBeenCalled();

    const stored = await media.upload('household-1', 'CAPTURE_AUDIO', {
      data: tooLarge,
      mime: 'audio/webm',
    });
    await expect(
      service.transcribeMedia({ householdId: 'household-1' }, stored.mediaId),
    ).rejects.toMatchObject({ code: 'AUDIO_TOO_LARGE', httpStatus: 400 });
    expect(asr).not.toHaveBeenCalled();
  });

  it('rejects a transcript the ASR wrote in another language', async () => {
    const say = (transcript: string) =>
      makeHarness({ asrResult: { transcript } }).service.transcribeUpload(
        { householdId: 'household-1' },
        { data: WEBM_AUDIO, mime: 'audio/webm' },
      );
    for (const heard of [
      '對滿海。',
      '안녕하세요',
      'สวัสดี',
      'Tôi muốn 雞',
      'Thank you.',
      'I want to buy a chicken',
      'Saya mau tanam sayur hari ini',
      'Où est le marché ?',
      '¿Cómo estás?',
      'Bugün domates diktim, çok güzel',
      'Hôm nay I planted some vegetables',
    ]) {
      await expect(say(heard)).rejects.toMatchObject({
        code: 'SPEECH_NOT_RECOGNIZED',
        httpStatus: 422,
      });
    }
    for (const heard of [
      'Tôi muốn mua một đàn gà.',
      'Tưới đường ruộng 20 m², 30°C'.normalize('NFD'),
      '20',
      'OK',
      'cam xanh ra hoa',
      'Bón NPK và phun Trichoderma cho rau ở Đắk Lắk',
      'Quả quýt khuya nghiêng, giếng nước xoáy, rượu ướt',
    ]) {
      expect((await say(heard)).transcript).toBe(heard);
    }
  });

  it('does not log raw audio or transcript', async () => {
    const logs: string[] = [];
    vi.spyOn(Logger.prototype, 'log').mockImplementation((message) => {
      logs.push(
        typeof message === 'string' ? message : JSON.stringify(message),
      );
    });
    const transcript = 'Họ tên Nguyễn Văn A, số điện thoại 0901234567';
    const { service } = makeHarness({ asrResult: { transcript } });

    await service.transcribeUpload(
      { householdId: 'household-1' },
      {
        data: Buffer.concat([WAV_AUDIO, Buffer.from('SECRET_RAW_AUDIO_BYTES')]),
        mime: 'audio/wav',
      },
    );

    const joined = logs.join('\n');
    expect(joined).toContain('speech.asr');
    expect(joined).toContain(`"transcriptChars":${transcript.length}`);
    expect(joined).not.toContain(transcript);
    expect(joined).not.toContain('Nguyễn Văn A');
    expect(joined).not.toContain('0901234567');
    expect(joined).not.toContain('SECRET_RAW_AUDIO_BYTES');
  });
});

describe('SpeechService TTS', () => {
  it('falls back to the configured voice when the client sends none', async () => {
    const { service, tts } = makeHarness({
      config: { AI_TTS_VOICE_BAC: 'Minh Quân' },
    });

    await service.synthesize(
      { householdId: 'household-1' },
      { text: 'Xin chào' },
    );

    expect(tts).toHaveBeenCalledWith(
      'Xin chào',
      { voice: 'Minh Quân' },
      { requestId: expect.any(String), householdId: 'household-1' },
    );
  });

  it('accepts Vietnamese voice names with diacritics and spaces', async () => {
    const { service, tts } = makeHarness();

    const result = await service.synthesize(
      { householdId: 'household-1' },
      { text: 'Xin chào', voice: 'Minh Quân' },
    );

    expect(result.audio.mediaId).toBeDefined();
    expect(tts).toHaveBeenCalledWith(
      'Xin chào',
      { voice: 'Minh Quân' },
      { requestId: expect.any(String), householdId: 'household-1' },
    );
  });

  it('synthesizes, stores audio with TTL, returns a signed url and caches repeats', async () => {
    const { service, tts } = makeHarness();

    const first = await service.synthesize(
      { householdId: 'household-1' },
      { text: 'Tưới nước cho luống cải', voice: 'nova', speed: 1.2 },
    );
    const second = await service.synthesize(
      { householdId: 'household-1' },
      { text: '  Tưới nước cho luống cải  ', voice: 'nova', speed: 1.2 },
    );

    expect(first.cached).toBe(false);
    expect(first.audio.mediaId).toBeDefined();
    expect(first.audio.url).toContain(
      `/api/v1/media-assets/${first.audio.mediaId}/content?`,
    );
    expect(first.audio.urlExpiresAt).toBeTruthy();
    expect(first.meta).toEqual({
      provider: 'test-provider',
      modelVersion: 'tts-model',
      promptVersion: 'tts.v1',
    });
    expect(first.audio.ttlAt).toBeInstanceOf(Date);
    expect(second.cached).toBe(true);
    expect(second.audio.mediaId).toBe(first.audio.mediaId);
    expect(second.audio.url).toContain(first.audio.mediaId);
    expect(tts).toHaveBeenCalledTimes(1);
    expect(tts).toHaveBeenCalledWith(
      'Tưới nước cho luống cải',
      { voice: 'nova', speed: 1.2 },
      { requestId: expect.any(String), householdId: 'household-1' },
    );
  });

  it('isolates cache per household and per voice/options', async () => {
    const { service, tts } = makeHarness();

    const h1 = await service.synthesize(
      { householdId: 'household-1' },
      { text: 'Cùng nội dung' },
    );
    const h2 = await service.synthesize(
      { householdId: 'household-2' },
      { text: 'Cùng nội dung' },
    );
    const voice = await service.synthesize(
      { householdId: 'household-1' },
      { text: 'Cùng nội dung', voice: 'nova' },
    );

    expect(h1.audio.mediaId).not.toBe(h2.audio.mediaId);
    expect(voice.audio.mediaId).not.toBe(h1.audio.mediaId);
    expect(tts).toHaveBeenCalledTimes(3);
  });

  it('re-synthesizes after cache TTL expires', async () => {
    const { service, tts, advanceMs } = makeHarness();
    const text = 'Nội dung hết hạn cache';

    const first = await service.synthesize(
      { householdId: 'household-1' },
      { text },
    );
    advanceMs(HOUR_MS + 1_000);
    const second = await service.synthesize(
      { householdId: 'household-1' },
      { text },
    );

    expect(second.cached).toBe(false);
    expect(second.audio.mediaId).not.toBe(first.audio.mediaId);
    expect(tts).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid text and options with clear 4xx errors without calling TTS', async () => {
    const { service, tts } = makeHarness({
      config: { SPEECH_TTS_MAX_CHARS: 20 },
    });

    await expect(
      service.synthesize({ householdId: 'h1' }, { text: '   ' }),
    ).rejects.toMatchObject({
      code: 'SPEECH_TTS_TEXT_REQUIRED',
      httpStatus: 400,
    });
    await expect(
      service.synthesize({ householdId: 'h1' }, { text: 'a'.repeat(21) }),
    ).rejects.toMatchObject({
      code: 'SPEECH_TTS_TEXT_TOO_LONG',
      httpStatus: 400,
    });
    await expect(
      service.synthesize({ householdId: 'h1' }, { text: 'ok', speed: 3 }),
    ).rejects.toMatchObject({
      code: 'SPEECH_TTS_SPEED_INVALID',
      httpStatus: 400,
    });
    await expect(
      service.synthesize(
        { householdId: 'h1' },
        { text: 'ok', voice: 'bad voice!' },
      ),
    ).rejects.toMatchObject({
      code: 'SPEECH_TTS_VOICE_INVALID',
      httpStatus: 400,
    });
    expect(tts).not.toHaveBeenCalled();
  });

  it('does not cache fallback audio under the primary provider key', async () => {
    const { service, tts } = makeHarness({
      ttsResult: {
        providerId: 'backup',
        audio: Buffer.concat([WAV_AUDIO, Buffer.from('fallback-audio')]),
      },
    });

    const fallback = await service.synthesize(
      { householdId: 'household-1' },
      { text: 'Câu trả lời' },
    );
    expect(fallback.cached).toBe(false);

    tts.mockResolvedValueOnce({
      audio: Buffer.concat([WAV_AUDIO, Buffer.from('primary-audio')]),
      mime: 'audio/wav',
      modelVersion: 'tts-model',
      promptVersion: 'tts.v1',
      provider: 'test-provider',
      providerId: 'primary',
    });
    const primary = await service.synthesize(
      { householdId: 'household-1' },
      { text: 'Câu trả lời' },
    );
    expect(primary.cached).toBe(false);
    expect(primary.audio.mediaId).not.toBe(fallback.audio.mediaId);

    const cachedPrimary = await service.synthesize(
      { householdId: 'household-1' },
      { text: 'Câu trả lời' },
    );
    expect(cachedPrimary.cached).toBe(true);
    expect(cachedPrimary.audio.mediaId).toBe(primary.audio.mediaId);
    expect(tts).toHaveBeenCalledTimes(2);
  });

  it('does not log text content, only metadata', async () => {
    const logs: string[] = [];
    vi.spyOn(Logger.prototype, 'log').mockImplementation((message) => {
      logs.push(
        typeof message === 'string' ? message : JSON.stringify(message),
      );
    });
    const text = 'Xin chào Nguyễn Văn A, mã hồ sơ 12345';
    const { service } = makeHarness();

    await service.synthesize({ householdId: 'household-1' }, { text });

    const joined = logs.join('\n');
    expect(joined).toContain('speech.tts');
    expect(joined).toContain(`"textChars":${text.length}`);
    expect(joined).not.toContain(text);
    expect(joined).not.toContain('Nguyễn Văn A');
    expect(joined).not.toContain('SECRET_TTS_AUDIO');
  });

  it('builds cache keys scoped by household, provider, text and options', () => {
    const base = {
      householdId: 'h1',
      providerScope: 'p1:model',
      text: 'câu',
      options: { voice: 'alloy', speed: 1 },
    };
    expect(ttsCacheKey(base)).toBe(ttsCacheKey({ ...base }));
    expect(ttsCacheKey(base)).not.toBe(
      ttsCacheKey({ ...base, householdId: 'h2' }),
    );
    expect(ttsCacheKey(base)).not.toBe(
      ttsCacheKey({ ...base, providerScope: 'p2:model' }),
    );
    expect(ttsCacheKey(base)).not.toBe(
      ttsCacheKey({ ...base, options: { ...base.options, speed: 2 } }),
    );
  });
});
