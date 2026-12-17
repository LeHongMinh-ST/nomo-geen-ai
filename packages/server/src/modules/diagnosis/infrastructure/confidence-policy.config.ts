import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  type ConfidencePolicyConfig,
  DEFAULT_CONFIDENCE_POLICY,
} from '../domain/diagnosis.js';

const confidencePolicySchema = z
  .object({
    version: z.string().trim().min(1).max(80),
    high: z.number().gt(0).lte(1),
    medium: z.number().gt(0).lt(1),
  })
  .strict()
  .refine((value) => value.high > value.medium, {
    message: 'high phải lớn hơn medium',
    path: ['high'],
  });

export function parseConfidencePolicy(raw: unknown): ConfidencePolicyConfig {
  const parsed = confidencePolicySchema.safeParse(raw);
  if (!parsed.success) {
    const reason = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`CONFIDENCE_POLICY_JSON không hợp lệ: ${reason}`);
  }
  return parsed.data;
}

export function loadConfidencePolicy(
  config: ConfigService,
): ConfidencePolicyConfig {
  const raw = config.get<string>('CONFIDENCE_POLICY_JSON');
  if (!raw?.trim()) return DEFAULT_CONFIDENCE_POLICY;
  try {
    return parseConfidencePolicy(JSON.parse(raw));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      reason.startsWith('CONFIDENCE_POLICY_JSON')
        ? reason
        : `CONFIDENCE_POLICY_JSON không hợp lệ: ${reason}`,
    );
  }
}

@Injectable()
export class ConfidencePolicyConfigService {
  private readonly config: ConfidencePolicyConfig;

  constructor(config: ConfigService) {
    this.config = loadConfidencePolicy(config);
  }

  get policy(): ConfidencePolicyConfig {
    return this.config;
  }
}
