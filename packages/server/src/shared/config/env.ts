import { z } from 'zod';

function booleanFromString(defaultValue?: boolean) {
  return z.preprocess(
    (value, ctx) => {
      if (value === undefined || value === null) return defaultValue;
      if (typeof value === 'boolean') return value;
      if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (normalized === '') return defaultValue;
        if (normalized === 'true' || normalized === '1') return true;
        if (normalized === 'false' || normalized === '0') return false;
      }
      ctx.addIssue({
        code: 'custom',
        message:
          'Giá trị boolean chỉ nhận true/false (hoặc 1/0, không phân biệt hoa thường).',
      });
      return z.NEVER;
    },
    defaultValue === undefined ? z.boolean().optional() : z.boolean(),
  );
}

const optionalTrimmedString = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}, z.string().optional());

const strictBooleanFromString = (defaultValue: boolean) =>
  z.preprocess((value, ctx) => {
    if (value === undefined || value === null) return defaultValue;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === '') return defaultValue;
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    ctx.addIssue({
      code: 'custom',
      message: 'Giá trị boolean chỉ nhận true hoặc false.',
    });
    return z.NEVER;
  }, z.boolean());

const baseEnvSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z
    .string()
    .min(1)
    .default(
      'postgresql://postgres:postgres@localhost:5432/nomo_green?schema=public',
    ),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('nomo-green-local-access-secret-change-me'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  COOKIE_SECURE: booleanFromString(true),
  COOKIE_DOMAIN: z.string().trim().optional(),
  MEDIA_DIR: z.string().default('./storage/media'),
  MEDIA_SIGNING_SECRET: z
    .string()
    .min(16)
    .default('nomo-green-local-media-secret-change-me'),
  MEDIA_MAX_IMAGE_BYTES: z.coerce.number().int().positive().default(5_242_880),
  MEDIA_MAX_AUDIO_BYTES: z.coerce.number().int().positive().default(10_485_760),
  MEDIA_DIAGNOSIS_TTL_DAYS: z.coerce.number().int().positive().default(30),
  MEDIA_AUDIO_TTL_HOURS: z.coerce.number().int().positive().default(24),
  MEDIA_NEWS_TTL_DAYS: z.coerce.number().int().positive().default(365),
  AI_PROVIDER: z
    .enum(['local', 'openai-compatible', 'deepseek'])
    .default('local'),
  AI_BASE_URL: z.string().url().optional(),
  AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().optional(),
  AI_VISION_MODEL: z.string().optional(),
  AI_VISION_BASE_URL: z.string().url().optional(),
  AI_VISION_API_KEY: z.string().optional(),
  AI_ASR_MODEL: z.string().optional(),
  AI_TTS_MODEL: z.string().optional(),
  AI_ROUTING_JSON: z.string().optional(),
  AI_EMBEDDING_PROVIDER: z.enum(['voyage', 'openai-compatible']).optional(),
  AI_EMBEDDING_MODEL: z.string().optional(),
  AI_EMBEDDING_BASE_URL: z.string().url().optional(),
  AI_EMBEDDING_API_KEY: z.string().optional(),
  AI_EMBEDDING_DIMENSION: z.coerce.number().int().positive().default(1024),
  AI_EMBEDDING_NORMALIZED: booleanFromString(true),
  AI_EMBEDDING_INPUT_TYPE_AWARE: booleanFromString(),
  AI_EMBEDDING_VERSION: z.string().default('1'),
  VECTOR_STORE: z.enum(['pgvector', 'qdrant']).default('pgvector'),
  QDRANT_URL: z.string().url().optional(),
  QDRANT_API_KEY: z.string().optional(),
  QDRANT_COLLECTION: z.string().default('knowledge_chunks'),
  QDRANT_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(12_000),
  MEDIA_CLEANUP_ENABLED: booleanFromString(true),
  MEDIA_CLEANUP_POLL_SECONDS: z.coerce.number().int().positive().default(300),
  WEATHER_PROVIDER: z.enum(['open-meteo', 'local']).default('open-meteo'),
  WEATHER_BASE_URL: z.string().url().default('https://api.open-meteo.com'),
  WEATHER_ALERTS_URL: z.string().url().optional(),
  WEATHER_TIMEOUT_MS: z.coerce.number().int().positive().default(8_000),
  WEATHER_REFRESH_MINUTES: z.coerce.number().int().positive().default(60),
  WEATHER_SCHEDULER_ENABLED: booleanFromString(true),
  WEATHER_SCHEDULER_POLL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60),
  CONFIDENCE_POLICY_JSON: z.string().optional(),
  CAPTURE_SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  CARE_REMINDER_ENABLED: booleanFromString(true),
  CARE_REMINDER_POLL_SECONDS: z.coerce.number().int().positive().default(60),
  SPEECH_TTS_MAX_CHARS: z.coerce.number().int().positive().default(4_000),
  SPEECH_TTS_CACHE_TTL_HOURS: z.coerce.number().int().positive().default(24),
  OUTBOX_WORKER_ENABLED: booleanFromString(true),
  OUTBOX_POLL_MS: z.coerce.number().int().positive().default(1_000),
  OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().positive().default(8),
  OUTBOX_CONCURRENCY: z.coerce.number().int().positive().max(20).default(1),
  RAG_EMBED_MIN_INTERVAL_MS: z.coerce.number().int().nonnegative().default(0),
  RAG_INGEST_LOCK_MS: z.coerce.number().int().positive().default(300_000),
  PUSH_VAPID_PUBLIC_KEY: optionalTrimmedString,
  PUSH_VAPID_PRIVATE_KEY: optionalTrimmedString,

  QUOTA_ENFORCED: strictBooleanFromString(false),
  BILLING_BANK_NAME: optionalTrimmedString,
  BILLING_BANK_ACCOUNT_NUMBER: optionalTrimmedString,
  BILLING_BANK_ACCOUNT_HOLDER: optionalTrimmedString,
  PUSH_VAPID_SUBJECT: z.preprocess((value) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }, z.string().default('mailto:admin@nomo.vn')),
});

// Keep unknown keys: AI_ROUTING_JSON references provider env names dynamically
// (baseUrlEnv/apiKeyEnv) and speech reads optional AI_TTS_VOICE_* keys.
export const envSchema = baseEnvSchema.passthrough().superRefine((env, ctx) => {
  if (env.VECTOR_STORE === 'qdrant' && !env.QDRANT_URL) {
    ctx.addIssue({
      code: 'custom',
      path: ['QDRANT_URL'],
      message: 'VECTOR_STORE=qdrant cần cấu hình QDRANT_URL.',
    });
  }
  const hasPublicKey = Boolean(env.PUSH_VAPID_PUBLIC_KEY);
  const hasPrivateKey = Boolean(env.PUSH_VAPID_PRIVATE_KEY);
  if (hasPublicKey !== hasPrivateKey) {
    ctx.addIssue({
      code: 'custom',
      path: ['PUSH_VAPID_PUBLIC_KEY'],
      message:
        'Cần cấu hình đủ cả PUSH_VAPID_PUBLIC_KEY và PUSH_VAPID_PRIVATE_KEY để bật Web Push.',
    });
  }
  if (
    hasPublicKey &&
    !/^(mailto:[^\s@]+@[^\s@]+|https:\/\/)/.test(env.PUSH_VAPID_SUBJECT)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['PUSH_VAPID_SUBJECT'],
      message: 'PUSH_VAPID_SUBJECT phải là mailto:... hoặc URL https://...',
    });
  }
  const bankFields = [
    env.BILLING_BANK_NAME,
    env.BILLING_BANK_ACCOUNT_NUMBER,
    env.BILLING_BANK_ACCOUNT_HOLDER,
  ];
  const bankFieldCount = bankFields.filter(Boolean).length;
  if (bankFieldCount > 0 && bankFieldCount < bankFields.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['BILLING_BANK_NAME'],
      message:
        'Cần điền đủ BILLING_BANK_NAME, BILLING_BANK_ACCOUNT_NUMBER và BILLING_BANK_ACCOUNT_HOLDER, hoặc để trống cả ba.',
    });
  }
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  return envSchema.parse(raw);
}
