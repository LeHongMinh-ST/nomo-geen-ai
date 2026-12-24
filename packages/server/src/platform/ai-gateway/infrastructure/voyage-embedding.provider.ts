import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  serviceUnavailable,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import {
  assertValidVector,
  normalizeVector,
} from '../../../shared/vector/vector.util.js';
import type {
  EmbeddingDescriptor,
  EmbeddingInput,
  EmbeddingPort,
  EmbeddingPurpose,
  EmbeddingResult,
} from '../domain/ai.ports.js';
import type { ProviderProfile } from '../domain/ai-routing.types.js';
import { readConfiguredEnv } from './config/env-value.util.js';

const voyageResponseSchema = z.object({
  data: z.array(
    z.object({
      embedding: z.array(z.number()),
      index: z.number().optional(),
    }),
  ),
  usage: z
    .object({
      total_tokens: z.number().optional(),
    })
    .optional(),
});

@Injectable()
export class VoyageEmbeddingProvider implements EmbeddingPort {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(
    config: ConfigService,
    private readonly profile: ProviderProfile,
  ) {
    const baseUrl = readConfiguredEnv(
      config,
      profile.baseUrlEnv ?? 'AI_EMBEDDING_BASE_URL',
    );
    const apiKey = readConfiguredEnv(
      config,
      profile.apiKeyEnv ?? 'AI_EMBEDDING_API_KEY',
    );
    if (!apiKey || !baseUrl) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider ${profile.id} cần base URL và API key (env ${profile.baseUrlEnv ?? 'AI_EMBEDDING_BASE_URL'}/${profile.apiKeyEnv ?? 'AI_EMBEDDING_API_KEY'}).`,
      );
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.timeoutMs = profile.limits?.timeoutMs ?? 15_000;
  }

  async embed(
    input: EmbeddingInput,
    _context?: unknown,
  ): Promise<EmbeddingResult> {
    const texts = input.texts.map((text) => text.trim());
    if (texts.some((text) => text.length === 0)) {
      throw unprocessable(
        'EMBEDDING_TEXT_REQUIRED',
        'Không được embedding chuỗi rỗng.',
      );
    }
    const descriptor = this.descriptorFor(input.purpose);
    if (texts.length === 0) {
      return { vectors: [], descriptor };
    }

    const batchSize = this.profile.limits?.maxBatchSize ?? 128;
    const vectors: number[][] = [];
    let totalTokens = 0;
    for (let offset = 0; offset < texts.length; offset += batchSize) {
      const batch = texts.slice(offset, offset + batchSize);
      const response = await this.requestBatch(
        batch,
        input.purpose,
        descriptor,
      );
      for (const item of response.data) {
        vectors.push(this.prepareVector(item.embedding, descriptor));
      }
      totalTokens += response.usage?.total_tokens ?? 0;
    }
    if (vectors.length !== texts.length) {
      throw unprocessable(
        'AI_INVALID_OUTPUT',
        'Voyage trả số vector không khớp số input.',
      );
    }
    return {
      vectors,
      descriptor,
      ...(totalTokens > 0 ? { usage: { tokens: totalTokens } } : {}),
    };
  }

  private descriptorFor(purpose: EmbeddingPurpose): EmbeddingDescriptor {
    const embedding = this.profile.embedding;
    const dimension = embedding?.dimension ?? 1024;
    const inputTypeAware = embedding?.inputTypeAware !== false;
    return {
      provider: this.profile.kind,
      model: this.profile.model,
      dimension,
      inputType: inputTypeAware ? purpose : 'none',
      normalized: embedding?.normalized !== false,
      version: embedding?.version ?? '1',
    };
  }

  private prepareVector(
    rawVector: unknown,
    descriptor: EmbeddingDescriptor,
  ): number[] {
    const vector = assertValidVector(
      rawVector,
      descriptor.dimension,
      'embedding',
    );
    return descriptor.normalized ? normalizeVector(vector) : vector;
  }

  private async requestBatch(
    texts: string[],
    purpose: EmbeddingPurpose,
    descriptor: EmbeddingDescriptor,
  ): Promise<{
    data: Array<{ embedding: number[] }>;
    usage?: { total_tokens?: number };
  }> {
    const inputTypeAware = descriptor.inputType !== 'none';
    const body: Record<string, unknown> = {
      model: this.profile.model,
      input: texts,
      output_dtype: 'float',
      output_dimension: descriptor.dimension,
      truncation: true,
    };
    if (inputTypeAware) {
      body.input_type = purpose;
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/embeddings`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw serviceUnavailable('AI_TIMEOUT', 'Voyage phản hồi quá lâu.');
      }
      throw serviceUnavailable(
        'AI_PROVIDER_UNAVAILABLE',
        'Không kết nối được Voyage.',
      );
    }

    if (response.status === 429) {
      throw serviceUnavailable(
        'AI_RATE_LIMITED',
        'Voyage đang giới hạn tần suất.',
      );
    }
    if (!response.ok) {
      throw serviceUnavailable(
        'AI_PROVIDER_FAILED',
        `Voyage trả lỗi ${response.status}.`,
      );
    }

    const parsed = voyageResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw unprocessable(
        'AI_INVALID_OUTPUT',
        'Voyage trả response không đúng cấu trúc.',
        parsed.error.issues,
      );
    }
    return parsed.data;
  }
}
