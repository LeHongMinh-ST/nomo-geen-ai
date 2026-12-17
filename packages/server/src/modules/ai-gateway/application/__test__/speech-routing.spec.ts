import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { serviceUnavailable } from '../../../../shared/errors/domain-error.js';
import type { ProviderAdapter } from '../../domain/ai-provider.adapter.js';
import type { ProviderProfile } from '../../domain/ai-routing.types.js';
import { AiRoutingConfigService } from '../../infrastructure/config/ai-routing.config.js';
import { parseAiRoutingConfig } from '../../infrastructure/config/ai-routing.schema.js';
import type { AiCallLogService } from '../ai-call-log.service.js';
import { AiGatewayService } from '../ai-gateway.service.js';
import { ModelRouterService } from '../model-router.service.js';
import { ProviderRegistry } from '../provider-registry.service.js';

function makeGateway(configValues: Record<string, unknown>) {
  const config = new ConfigService(configValues);
  const routingConfig = new AiRoutingConfigService(config);
  const registry = new ProviderRegistry(config, routingConfig);
  const callLogs = {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AiCallLogService;
  const router = new ModelRouterService(registry, callLogs, routingConfig);
  return {
    gateway: new AiGatewayService(router),
    callLogs,
    registry,
    routingConfig,
  };
}

const configuredRouting = {
  AI_BASE_URL: 'https://speech.example.test/v1',
  AI_API_KEY: 'test-key',
  AI_ROUTING_JSON: JSON.stringify({
    providers: [
      {
        id: 'speech-vendor',
        kind: 'openai-compatible',
        baseUrlEnv: 'AI_BASE_URL',
        apiKeyEnv: 'AI_API_KEY',
        model: 'vendor-llm',
        asrModel: 'vendor-asr',
        ttsModel: 'vendor-tts',
        capabilities: ['asr.transcribe', 'tts.synthesize'],
        limits: { timeoutMs: 5_000 },
      },
    ],
    routes: {
      'speech.asr': { primary: 'speech-vendor' },
      'speech.tts': { primary: 'speech-vendor' },
    },
  }),
};

const primaryWithBackupRouting = {
  AI_BASE_URL: 'https://speech.example.test/v1',
  AI_API_KEY: 'test-key',
  AI_ROUTING_JSON: JSON.stringify({
    providers: [
      {
        id: 'speech-primary',
        kind: 'openai-compatible',
        baseUrlEnv: 'AI_BASE_URL',
        apiKeyEnv: 'AI_API_KEY',
        model: 'primary-llm',
        ttsModel: 'primary-tts',
        capabilities: ['tts.synthesize'],
        limits: { timeoutMs: 5_000 },
      },
      {
        id: 'speech-backup',
        kind: 'openai-compatible',
        baseUrlEnv: 'AI_BASE_URL',
        apiKeyEnv: 'AI_API_KEY',
        model: 'backup-llm',
        ttsModel: 'backup-tts',
        capabilities: ['tts.synthesize'],
        limits: { timeoutMs: 5_000 },
      },
    ],
    routes: {
      'speech.tts': {
        primary: 'speech-primary',
        fallback: ['speech-backup'],
      },
    },
  }),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Speech routing with legacy local dev config', () => {
  it('uses deterministic local ASR/TTS when AI_PROVIDER=local (dev primary)', async () => {
    const { gateway, callLogs } = makeGateway({
      AI_PROVIDER: 'local',
      AI_TIMEOUT_MS: 5_000,
    });

    const asr = await gateway.transcribe(Buffer.from('audio'), 'audio/wav', {
      householdId: 'household-1',
    });
    expect(asr.transcript).toBe('Hôm nay trồng 1 luống cải ngọt');
    expect(asr.confidence).toBe(0.3);
    expect(asr.modelVersion).toBe('local-asr-v1');
    expect(asr.providerId).toBe('primary');
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        useCase: 'speech.asr',
        provider: 'primary',
        status: 'SUCCESS',
      }),
    );

    const tts = await gateway.synthesize(
      'Tưới nước cho cải',
      { voice: 'nova', speed: 1 },
      { householdId: 'household-1' },
    );
    expect(tts.mime).toBe('audio/wav');
    expect(tts.modelVersion).toBe('local-tts-v1');
    expect(tts.providerId).toBe('primary');
    expect(tts.audio.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(tts.audio.subarray(8, 12).toString('ascii')).toBe('WAVE');

    const same = await gateway.synthesize('Tưới nước cho cải', {
      voice: 'nova',
      speed: 1,
    });
    expect(same.audio.equals(tts.audio)).toBe(true);
    const faster = await gateway.synthesize('Tưới nước cho cải', {
      voice: 'nova',
      speed: 2,
    });
    expect(faster.audio.length).toBeLessThan(tts.audio.length);
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        useCase: 'speech.tts',
        provider: 'primary',
        status: 'SUCCESS',
      }),
    );
  });
});

describe('Speech routing with AI_ROUTING_JSON configured provider', () => {
  it('selects configured openai-compatible provider for ASR and maps response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ text: 'Xin chào', model: 'vendor-asr-v2' }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { gateway, registry, callLogs } = makeGateway(configuredRouting);

    expect(registry.get('speech-vendor')?.profile.kind).toBe(
      'openai-compatible',
    );
    const result = await gateway.transcribe(
      Buffer.from('audio-bytes'),
      'audio/webm',
      { householdId: 'household-1' },
    );

    expect(result.transcript).toBe('Xin chào');
    expect(result.modelVersion).toBe('vendor-asr-v2');
    expect(result.provider).toBe('openai-compatible');
    expect(result.providerId).toBe('speech-vendor');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://speech.example.test/v1/audio/transcriptions',
    );
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        useCase: 'speech.asr',
        provider: 'speech-vendor',
        status: 'SUCCESS',
      }),
    );
  });

  it('fails closed with 5xx and never serves local fallback when configured ASR fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('network down')),
    );
    const { gateway, callLogs } = makeGateway(configuredRouting);

    await expect(
      gateway.transcribe(Buffer.from('audio-bytes'), 'audio/webm', {
        householdId: 'household-1',
      }),
    ).rejects.toMatchObject({
      httpStatus: 503,
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'speech-vendor',
        status: 'FAILED',
      }),
    );
    expect(callLogs.record).not.toHaveBeenCalledWith(
      expect.objectContaining({ status: 'SUCCESS' }),
    );
  });

  it('sends voice/speed to configured TTS provider and fails closed on error', async () => {
    const audioBytes = new Uint8Array([0x49, 0x44, 0x33, 0x04]);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(audioBytes, {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { gateway, callLogs } = makeGateway(configuredRouting);

    const result = await gateway.synthesize(
      'Đọc câu trả lời',
      { voice: 'nova', speed: 1.25 },
      { householdId: 'household-1' },
    );

    expect(result.mime).toBe('audio/mpeg');
    expect(result.modelVersion).toBe('vendor-tts');
    expect(result.providerId).toBe('speech-vendor');
    expect(result.audio.equals(Buffer.from(audioBytes))).toBe(true);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://speech.example.test/v1/audio/speech',
    );
    const requestBody = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as Record<string, unknown>;
    expect(requestBody).toMatchObject({
      model: 'vendor-tts',
      input: 'Đọc câu trả lời',
      voice: 'nova',
      speed: 1.25,
    });
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        useCase: 'speech.tts',
        provider: 'speech-vendor',
        status: 'SUCCESS',
      }),
    );

    fetchMock.mockRejectedValueOnce(new Error('tts down'));
    await expect(
      gateway.synthesize(
        'Đọc câu trả lời',
        { voice: 'nova' },
        {
          householdId: 'household-1',
        },
      ),
    ).rejects.toMatchObject({ httpStatus: 503 });
  });

  it('allows non-local backup provider and reports actual serving provider', async () => {
    const primaryAudio = new Uint8Array([0x01, 0x02, 0x03]);
    const backupAudio = new Uint8Array([0x09, 0x08]);
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('primary down'))
      .mockResolvedValueOnce(
        new Response(backupAudio, {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(primaryAudio, {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const { gateway, callLogs } = makeGateway(primaryWithBackupRouting);

    const fallback = await gateway.synthesize('Đọc câu', { voice: 'nova' });
    expect(fallback.providerId).toBe('speech-backup');
    expect(fallback.audio.equals(Buffer.from(backupAudio))).toBe(true);

    const recovered = await gateway.synthesize('Đọc câu', { voice: 'nova' });
    expect(recovered.providerId).toBe('speech-primary');
    expect(recovered.audio.equals(Buffer.from(primaryAudio))).toBe(true);
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'speech-primary',
        status: 'FAILED',
      }),
    );
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'speech-backup',
        status: 'SUCCESS',
      }),
    );
  });
});

describe('Speech routing guard against local fallback', () => {
  it('rejects schema config with local fallback for speech routes', () => {
    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'real-asr',
            kind: 'openai-compatible',
            model: 'whisper-1',
            capabilities: ['asr.transcribe'],
          },
          {
            id: 'local-dev',
            kind: 'local',
            model: 'local-extractive-v1',
            capabilities: ['asr.transcribe'],
          },
        ],
        routes: {
          'speech.asr': {
            primary: 'real-asr',
            fallback: ['local-dev'],
          },
        },
      }),
    ).toThrow(/fallback sang provider local/);
  });

  it('router skips local fallback even if config bypasses schema', async () => {
    const primaryProfile: ProviderProfile = {
      id: 'real-asr',
      kind: 'openai-compatible',
      model: 'whisper-1',
      capabilities: ['asr.transcribe'],
    };
    const localProfile: ProviderProfile = {
      id: 'local-dev',
      kind: 'local',
      model: 'local-extractive-v1',
      capabilities: ['asr.transcribe'],
    };
    const localTranscribe = vi.fn().mockResolvedValue({
      transcript: 'FAKE',
      confidence: 0.3,
      modelVersion: 'local-asr-v1',
      promptVersion: 'local-asr.v1',
    });
    const adapters = new Map<string, ProviderAdapter>([
      [
        'real-asr',
        {
          transcribe: vi
            .fn()
            .mockRejectedValue(
              serviceUnavailable('AI_PROVIDER_FAILED', 'down'),
            ),
        },
      ],
      ['local-dev', { transcribe: localTranscribe }],
    ]);
    const registry = {
      get: vi.fn((id: string) => {
        if (id === 'real-asr') {
          return { profile: primaryProfile, adapter: adapters.get(id) };
        }
        if (id === 'local-dev') {
          return { profile: localProfile, adapter: adapters.get(id) };
        }
        return undefined;
      }),
    } as unknown as ProviderRegistry;
    const routingConfig = {
      routing: {
        providers: [primaryProfile, localProfile],
        routes: {
          'speech.asr': {
            primary: 'real-asr',
            fallback: ['local-dev'],
          },
        },
      },
    } as unknown as AiRoutingConfigService;
    const callLogs = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AiCallLogService;
    const router = new ModelRouterService(registry, callLogs, routingConfig);

    await expect(
      router.execute({
        useCase: 'speech.asr',
        invoke: (adapter) => {
          if (!adapter.transcribe) throw new Error('missing method');
          return adapter.transcribe(Buffer.from('audio'), 'audio/wav');
        },
      }),
    ).rejects.toMatchObject({ httpStatus: 503 });
    expect(localTranscribe).not.toHaveBeenCalled();
  });
});
