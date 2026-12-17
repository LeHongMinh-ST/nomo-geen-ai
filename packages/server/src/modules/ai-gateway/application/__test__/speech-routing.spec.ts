import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiRoutingConfigService } from '../../infrastructure/config/ai-routing.config.js';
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
      {
        id: 'local-fallback',
        kind: 'local',
        model: 'local-extractive-v1',
        capabilities: ['asr.transcribe', 'tts.synthesize'],
        limits: { timeoutMs: 5_000 },
      },
    ],
    routes: {
      'speech.asr': {
        primary: 'speech-vendor',
        fallback: ['local-fallback'],
      },
      'speech.tts': {
        primary: 'speech-vendor',
        fallback: ['local-fallback'],
      },
    },
  }),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Speech routing with legacy local dev config', () => {
  it('uses deterministic local ASR/TTS when AI_PROVIDER=local', async () => {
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

  it('falls back to local provider when configured ASR fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('network down')),
    );
    const { gateway, callLogs } = makeGateway(configuredRouting);

    const result = await gateway.transcribe(
      Buffer.from('audio-bytes'),
      'audio/webm',
      { householdId: 'household-1' },
    );

    expect(result.transcript).toBe('Hôm nay trồng 1 luống cải ngọt');
    expect(result.provider).toBe('local');
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'speech-vendor',
        status: 'FAILED',
      }),
    );
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'local-fallback',
        status: 'SUCCESS',
      }),
    );
  });

  it('sends voice/speed to configured TTS provider and falls back on failure', async () => {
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
      { voice: 'nova', speed: 1.25, lang: 'vi' },
      { householdId: 'household-1' },
    );

    expect(result.mime).toBe('audio/mpeg');
    expect(result.modelVersion).toBe('vendor-tts');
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
    const fallback = await gateway.synthesize(
      'Đọc câu trả lời',
      { voice: 'nova' },
      { householdId: 'household-1' },
    );
    expect(fallback.provider).toBe('local');
    expect(fallback.mime).toBe('audio/wav');
  });
});
