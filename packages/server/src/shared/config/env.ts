import { z } from 'zod';

const booleanFromString = z
  .union([z.boolean(), z.string()])
  .transform((value) =>
    typeof value === 'boolean' ? value : value.toLowerCase() === 'true',
  );

export const envSchema = z.object({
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
  COOKIE_SECURE: booleanFromString.default(true),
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
  AI_PROVIDER: z.enum(['local', 'openai-compatible']).default('local'),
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
  AI_EMBEDDING_NORMALIZED: booleanFromString.default(true),
  AI_EMBEDDING_INPUT_TYPE_AWARE: booleanFromString.default(true),
  AI_EMBEDDING_VERSION: z.string().default('1'),
  VECTOR_STORE: z.enum(['pgvector', 'qdrant']).default('pgvector'),
  QDRANT_URL: z.string().url().optional(),
  QDRANT_API_KEY: z.string().optional(),
  QDRANT_COLLECTION: z.string().default('knowledge_chunks'),
  QDRANT_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(12_000),
  MEDIA_CLEANUP_ENABLED: booleanFromString.default(true),
  MEDIA_CLEANUP_POLL_SECONDS: z.coerce.number().int().positive().default(300),
  WEATHER_PROVIDER: z.enum(['open-meteo', 'local']).default('open-meteo'),
  WEATHER_BASE_URL: z.string().url().default('https://api.open-meteo.com'),
  WEATHER_ALERTS_URL: z.string().url().optional(),
  WEATHER_TIMEOUT_MS: z.coerce.number().int().positive().default(8_000),
  WEATHER_REFRESH_MINUTES: z.coerce.number().int().positive().default(60),
  WEATHER_SCHEDULER_ENABLED: booleanFromString.default(true),
  WEATHER_SCHEDULER_POLL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60),
  CONFIDENCE_POLICY_JSON: z.string().optional(),
  CAPTURE_SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  CARE_REMINDER_ENABLED: booleanFromString.default(true),
  CARE_REMINDER_POLL_SECONDS: z.coerce.number().int().positive().default(60),
  SPEECH_TTS_MAX_CHARS: z.coerce.number().int().positive().default(4_000),
  SPEECH_TTS_CACHE_TTL_HOURS: z.coerce.number().int().positive().default(24),
  OUTBOX_WORKER_ENABLED: booleanFromString.default(true),
  OUTBOX_POLL_MS: z.coerce.number().int().positive().default(1_000),
  OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().positive().default(8),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  return envSchema.parse(raw);
}
