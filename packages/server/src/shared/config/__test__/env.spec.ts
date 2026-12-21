import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { loadAiRoutingConfig } from '../../../modules/ai-gateway/infrastructure/config/ai-routing.config.js';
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
