import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { loadAiRoutingConfig } from '../../../platform/ai-gateway/infrastructure/config/ai-routing.config.js';
import { OpenAiCompatibleProvider } from '../../../platform/ai-gateway/infrastructure/openai-compatible.provider.js';
import { validateEnv } from '../env.js';

describe('validateEnv strict booleans (#71)', () => {
  it('rejects invalid boolean strings during config validation', () => {
    expect(() =>
      validateEnv({ AI_EMBEDDING_INPUT_TYPE_AWARE: 'flase' }),
    ).toThrow(/boolean|true\/false/);
    expect(() => validateEnv({ AI_EMBEDDING_NORMALIZED: 'yes' })).toThrow(
      /boolean|true\/false/,
    );
  });

  it('accepts deepseek as a remote AI provider', () => {
    expect(validateEnv({ AI_PROVIDER: 'deepseek' }).AI_PROVIDER).toBe(
      'deepseek',
    );
  });

  it('keeps dynamic provider and TTS voice env keys for ConfigService', () => {
    const env = validateEnv({
      AI_ROUTING_JSON: JSON.stringify({
        providers: [
          {
            id: 'vieneu-tts',
            kind: 'openai-compatible',
            baseUrlEnv: 'VIENEU_BASE_URL',
            apiKeyEnv: 'VIENEU_API_KEY',
            model: 'vieneu-v4',
            capabilities: ['tts.synthesize'],
          },
        ],
        routes: { 'speech.tts': { primary: 'vieneu-tts' } },
      }),
      VIENEU_BASE_URL: 'https://api.vieneu.io/api/v1',
      VIENEU_API_KEY: 'vn_sk_test',
      AI_TTS_VOICE_BAC: 'ban-mai',
    });
    const config = new ConfigService(env);
    expect(config.get<string>('VIENEU_BASE_URL')).toBe(
      'https://api.vieneu.io/api/v1',
    );
    expect(config.get<string>('AI_TTS_VOICE_BAC')).toBe('ban-mai');
    const routing = loadAiRoutingConfig(config);
    const profile = routing.providers.find(
      (provider) => provider.id === 'vieneu-tts',
    );
    expect(profile).toBeTruthy();
    expect(new OpenAiCompatibleProvider(config, profile)).toBeInstanceOf(
      OpenAiCompatibleProvider,
    );
  });

  it('accepts boolean spellings 1/0, true/false with trim and case-insensitive', () => {
    expect(
      validateEnv({ AI_EMBEDDING_INPUT_TYPE_AWARE: '1' })
        .AI_EMBEDDING_INPUT_TYPE_AWARE,
    ).toBe(true);
    expect(
      validateEnv({ AI_EMBEDDING_INPUT_TYPE_AWARE: '0' })
        .AI_EMBEDDING_INPUT_TYPE_AWARE,
    ).toBe(false);
    expect(
      validateEnv({ AI_EMBEDDING_INPUT_TYPE_AWARE: ' TRUE ' })
        .AI_EMBEDDING_INPUT_TYPE_AWARE,
    ).toBe(true);
    expect(
      validateEnv({ AI_EMBEDDING_INPUT_TYPE_AWARE: 'False' })
        .AI_EMBEDDING_INPUT_TYPE_AWARE,
    ).toBe(false);
  });

  it('validates Web Push VAPID keys as an optional pair', () => {
    expect(validateEnv({}).PUSH_VAPID_SUBJECT).toBe('mailto:admin@nomo.vn');
    expect(() => validateEnv({ PUSH_VAPID_PUBLIC_KEY: 'public-only' })).toThrow(
      /PUSH_VAPID_PRIVATE_KEY/,
    );
    expect(() =>
      validateEnv({
        PUSH_VAPID_PUBLIC_KEY: 'public',
        PUSH_VAPID_PRIVATE_KEY: 'private',
        PUSH_VAPID_SUBJECT: 'not-a-mailto',
      }),
    ).toThrow(/PUSH_VAPID_SUBJECT/);
    const env = validateEnv({
      PUSH_VAPID_PUBLIC_KEY: 'public',
      PUSH_VAPID_PRIVATE_KEY: 'private',
      PUSH_VAPID_SUBJECT: 'mailto:admin@nomo.vn',
    });
    expect(env.PUSH_VAPID_PUBLIC_KEY).toBe('public');
  });

  it('defaults QUOTA_ENFORCED to false, parses true, and rejects invalid values', () => {
    expect(validateEnv({}).QUOTA_ENFORCED).toBe(false);
    expect(validateEnv({ QUOTA_ENFORCED: 'true' }).QUOTA_ENFORCED).toBe(true);
    expect(validateEnv({ QUOTA_ENFORCED: 'false' }).QUOTA_ENFORCED).toBe(false);
    expect(() => validateEnv({ QUOTA_ENFORCED: 'abc' })).toThrow(
      /boolean|true\/false/,
    );
  });

  it('requires billing bank fields as a complete group', () => {
    expect(validateEnv({}).BILLING_BANK_NAME).toBeUndefined();
    expect(() => validateEnv({ BILLING_BANK_NAME: 'Vietcombank' })).toThrow(
      /BILLING_BANK_/,
    );
    const env = validateEnv({
      BILLING_BANK_NAME: 'Vietcombank',
      BILLING_BANK_ACCOUNT_NUMBER: '0123456789',
      BILLING_BANK_ACCOUNT_HOLDER: 'NGUYEN VAN A',
    });
    expect(env.BILLING_BANK_NAME).toBe('Vietcombank');
    expect(env.BILLING_BANK_ACCOUNT_NUMBER).toBe('0123456789');
    expect(env.BILLING_BANK_ACCOUNT_HOLDER).toBe('NGUYEN VAN A');
  });

  it('fails fast when VECTOR_STORE=qdrant lacks QDRANT_URL (#76)', () => {
    expect(() => validateEnv({ VECTOR_STORE: 'qdrant' })).toThrow(/QDRANT_URL/);
    const configured = validateEnv({
      VECTOR_STORE: 'qdrant',
      QDRANT_URL: 'http://localhost:6333',
    });
    expect(configured.QDRANT_URL).toBe('http://localhost:6333');
    expect(validateEnv({}).VECTOR_STORE).toBe('pgvector');
  });

  it('treats empty string as unset so Voyage defaults inputTypeAware=true and OpenAI-compatible false', () => {
    const voyageEnv = validateEnv({
      AI_EMBEDDING_INPUT_TYPE_AWARE: '',
      AI_EMBEDDING_PROVIDER: 'voyage',
    });
    expect(voyageEnv.AI_EMBEDDING_INPUT_TYPE_AWARE).toBeUndefined();
    const voyage = loadAiRoutingConfig(new ConfigService(voyageEnv));
    expect(
      voyage.providers.find((provider) => provider.id === 'embedding')
        ?.embedding?.inputTypeAware,
    ).toBe(true);

    const openaiEnv = validateEnv({
      AI_EMBEDDING_INPUT_TYPE_AWARE: '',
      AI_EMBEDDING_PROVIDER: 'openai-compatible',
    });
    const openai = loadAiRoutingConfig(new ConfigService(openaiEnv));
    expect(
      openai.providers.find((provider) => provider.id === 'embedding')
        ?.embedding?.inputTypeAware,
    ).toBe(false);
  });
});
