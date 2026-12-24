import { z } from 'zod';
import {
  AI_CAPABILITIES,
  AI_USE_CASES,
  PROVIDER_KINDS,
  USE_CASE_CAPABILITY,
} from '../../domain/ai-capabilities.js';
import {
  type AiRoutingConfig,
  ONNX_OUTPUT_TYPES,
  ONNX_PREPROCESS_VERSIONS,
} from '../../domain/ai-routing.types.js';

const limitsSchema = z
  .object({
    timeoutMs: z.number().int().positive().optional(),
    maxRetries: z.number().int().nonnegative().optional(),
    maxImages: z.number().int().positive().optional(),
    maxInputTokens: z.number().int().positive().optional(),
    maxBatchSize: z.number().int().positive().optional(),
  })
  .strict();

const embeddingConfigSchema = z
  .object({
    dimension: z.number().int().positive(),
    normalized: z.boolean().optional(),
    inputTypeAware: z.boolean(),
    version: z.string().min(1).optional(),
  })
  .strict();

const thresholdsSchema = z
  .object({
    high: z.number().gt(0).lte(1),
    medium: z.number().gt(0).lt(1),
  })
  .strict()
  .refine((value) => value.high > value.medium, {
    message: 'high phải lớn hơn medium',
    path: ['high'],
  });

const ONNX_ONLY_FIELDS = [
  'modelPathEnv',
  'labelsPathEnv',
  'modelChecksumSha256',
  'thresholds',
  'preprocessVersion',
  'outputType',
  'inputSize',
  'maxConcurrency',
  'maxQueueSize',
] as const;

const providerSchema = z
  .object({
    id: z.string().min(1).max(80),
    kind: z.enum(PROVIDER_KINDS),
    baseUrlEnv: z.string().min(1).optional(),
    apiKeyEnv: z.string().min(1).optional(),
    modelPathEnv: z.string().min(1).max(120).optional(),
    labelsPathEnv: z.string().min(1).max(120).optional(),
    modelChecksumSha256: z
      .string()
      .regex(
        /^[a-f0-9]{64}$/,
        'modelChecksumSha256 phải là 64 ký tự hex thường',
      )
      .optional(),
    model: z.string().min(1),
    visionModel: z.string().min(1).optional(),
    asrModel: z.string().min(1).optional(),
    ttsModel: z.string().min(1).optional(),
    capabilities: z.array(z.enum(AI_CAPABILITIES)).min(1),
    limits: limitsSchema.optional(),
    dataRegion: z.string().min(1).optional(),
    supportsJsonSchema: z.boolean().optional(),
    embedding: embeddingConfigSchema.optional(),
    thresholds: thresholdsSchema.optional(),
    preprocessVersion: z.enum(ONNX_PREPROCESS_VERSIONS).optional(),
    outputType: z.enum(ONNX_OUTPUT_TYPES).optional(),
    inputSize: z.number().int().min(32).max(1024).optional(),
    maxConcurrency: z.number().int().min(1).max(16).optional(),
    maxQueueSize: z.number().int().min(0).max(64).optional(),
  })
  .strict();

const routeSchema = z
  .object({
    primary: z.string().min(1),
    fallback: z.array(z.string().min(1)).default([]),
    promptVersion: z.string().min(1).optional(),
    maxContextChunks: z.number().int().positive().optional(),
    timeoutMs: z.number().int().positive().optional(),
    maxRetries: z.number().int().nonnegative().optional(),
    requireDataRegion: z.string().min(1).optional(),
  })
  .strict();

const routesShape: Record<string, z.ZodOptional<typeof routeSchema>> = {};
for (const useCase of AI_USE_CASES) {
  routesShape[useCase] = routeSchema.optional();
}
const routesSchema = z.object(routesShape).strict();

export const aiRoutingConfigSchema = z
  .object({
    providers: z.array(providerSchema).min(1),
    routes: routesSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const providerById = new Map<string, (typeof value.providers)[number]>();
    for (const provider of value.providers) {
      if (providerById.has(provider.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['providers'],
          message: `Provider id bị trùng: ${provider.id}`,
        });
      }
      providerById.set(provider.id, provider);
      if (provider.kind === 'onnx') {
        if (!provider.modelPathEnv) {
          ctx.addIssue({
            code: 'custom',
            path: ['providers', provider.id, 'modelPathEnv'],
            message: `Provider onnx ${provider.id} phải khai báo modelPathEnv (tên biến môi trường chứa đường dẫn model ONNX).`,
          });
        }
        if (!provider.labelsPathEnv) {
          ctx.addIssue({
            code: 'custom',
            path: ['providers', provider.id, 'labelsPathEnv'],
            message: `Provider onnx ${provider.id} phải khai báo labelsPathEnv (tên biến môi trường chứa đường dẫn labels JSON).`,
          });
        }
        if (!provider.modelChecksumSha256) {
          ctx.addIssue({
            code: 'custom',
            path: ['providers', provider.id, 'modelChecksumSha256'],
            message: `Provider onnx ${provider.id} phải khai báo modelChecksumSha256 (sha256 artifact model).`,
          });
        }
        if (!provider.capabilities.includes('vision.analyze')) {
          ctx.addIssue({
            code: 'custom',
            path: ['providers', provider.id, 'capabilities'],
            message: `Provider onnx ${provider.id} chỉ hỗ trợ vision.analyze và phải khai báo capability này.`,
          });
        }
      } else {
        for (const field of ONNX_ONLY_FIELDS) {
          if (provider[field] !== undefined) {
            ctx.addIssue({
              code: 'custom',
              path: ['providers', provider.id, field],
              message: `Provider ${provider.id} kind ${provider.kind} không dùng cấu hình ONNX ${field}; chỉ provider kind onnx mới khai báo.`,
            });
          }
        }
      }
      const hasEmbeddingCapability = provider.capabilities.some((capability) =>
        capability.startsWith('embedding.'),
      );
      if (hasEmbeddingCapability) {
        if (!provider.embedding) {
          ctx.addIssue({
            code: 'custom',
            path: ['providers', provider.id, 'embedding'],
            message:
              'Provider có capability embedding phải khai báo embedding.dimension và embedding.inputTypeAware.',
          });
        } else {
          if (provider.embedding.dimension !== 1024) {
            ctx.addIssue({
              code: 'custom',
              path: ['providers', provider.id, 'embedding', 'dimension'],
              message: `Provider ${provider.id} dùng embedding cho KnowledgeChunk phải có embedding.dimension=1024 (nhận ${provider.embedding.dimension}).`,
            });
          }
          if (
            provider.kind === 'openai-compatible' &&
            provider.embedding.inputTypeAware
          ) {
            ctx.addIssue({
              code: 'custom',
              path: ['providers', provider.id, 'embedding', 'inputTypeAware'],
              message: `Provider ${provider.id} kind openai-compatible không gửi input_type; đặt embedding.inputTypeAware=false.`,
            });
          }
        }
      }
    }

    const hasEmbeddingCapability = value.providers.some((provider) =>
      provider.capabilities.some((capability) =>
        capability.startsWith('embedding.'),
      ),
    );
    if (hasEmbeddingCapability) {
      for (const useCase of [
        'rag.embed.documents',
        'rag.embed.queries',
      ] as const) {
        if (!value.routes[useCase]) {
          ctx.addIssue({
            code: 'custom',
            path: ['routes', useCase],
            message: `Provider embedding phải có route ${useCase}.`,
          });
        }
      }
    }

    for (const useCase of AI_USE_CASES) {
      const route = value.routes[useCase];
      if (!route) continue;
      const capability = USE_CASE_CAPABILITY[useCase];
      const ids = [route.primary, ...route.fallback];
      for (const providerId of ids) {
        const provider = providerById.get(providerId);
        if (!provider) {
          ctx.addIssue({
            code: 'custom',
            path: ['routes', useCase],
            message: `Provider không tồn tại: ${providerId}`,
          });
          continue;
        }
        if (
          useCase.startsWith('rag.embed.') &&
          provider.embedding?.dimension !== 1024
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['routes', useCase],
            message:
              'RAG embedding route yêu cầu embedding.dimension=1024 cho KnowledgeChunk.',
          });
        }
        if (!provider.capabilities.includes(capability)) {
          ctx.addIssue({
            code: 'custom',
            path: ['routes', useCase],
            message: `Provider ${providerId} không khai báo capability ${capability}.`,
          });
        }
      }
      if (
        useCase === 'speech.asr' ||
        useCase === 'speech.tts' ||
        useCase === 'diagnosis.vision' ||
        useCase === 'assistant.plan'
      ) {
        for (const providerId of route.fallback) {
          const provider = providerById.get(providerId);
          if (provider?.kind === 'local') {
            ctx.addIssue({
              code: 'custom',
              path: ['routes', useCase, 'fallback'],
              message: `Route ${useCase} không được fallback sang provider local (${providerId}); local chỉ dùng làm primary ở chế độ dev.`,
            });
          }
        }
      }
    }
  });

export function parseAiRoutingConfig(raw: unknown): AiRoutingConfig {
  const parsed = aiRoutingConfigSchema.parse(raw);
  return parsed as AiRoutingConfig;
}
