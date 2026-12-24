import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DomainError,
  serviceUnavailable,
} from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import {
  type AiUseCase,
  USE_CASE_CAPABILITY,
} from '../domain/ai-capabilities.js';
import type { ProviderAdapter } from '../domain/ai-provider.adapter.js';
import type {
  AiCallContext,
  AiCallUsage,
  ProviderProfile,
  RouteConfig,
} from '../domain/ai-routing.types.js';
import { AiRoutingConfigService } from '../infrastructure/config/ai-routing.config.js';
import { AiCallLogService } from './ai-call-log.service.js';
import { ProviderCircuitBreaker } from './provider-circuit-breaker.js';
import { ProviderRegistry } from './provider-registry.service.js';

export interface RouterExecutionOptions<T> {
  useCase: AiUseCase;
  context?: AiCallContext;
  invoke: (adapter: ProviderAdapter, profile: ProviderProfile) => Promise<T>;
  /**
   * Cho phép route thử provider dự phòng khi primary trả kết quả hợp lệ
   * nhưng không đủ tin cậy (ví dụ ONNX vision abstain), thay vì trả ngay.
   */
  shouldFallbackOnResult?: (result: T, profile: ProviderProfile) => boolean;
  metaOf?: (result: T) => {
    model?: string;
    modelVersion?: string;
    promptVersion?: string;
    policyVersion?: string;
    kbVersion?: string;
    usage?: AiCallUsage & { cachedInputTokens?: number };
  };
}

export const AI_CALLS_PER_DAY = 200;
export const ASR_CALLS_PER_DAY = 60;
export const AI_DAILY_LIMIT_MESSAGE =
  'Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau.';

const RETRYABLE_ERROR_CODES = new Set([
  'AI_TIMEOUT',
  'AI_PROVIDER_UNAVAILABLE',
  'AI_PROVIDER_FAILED',
  'AI_RATE_LIMITED',
]);

const FORBIDDEN_LOCAL_FALLBACK_USE_CASES: Partial<Record<AiUseCase, true>> = {
  'speech.asr': true,
  'speech.tts': true,
  'diagnosis.vision': true,
  'assistant.plan': true,
};

@Injectable()
export class ModelRouterService {
  private readonly breaker = new ProviderCircuitBreaker();
  private readonly inFlight = new Map<string, { total: number; asr: number }>();

  constructor(
    @Inject(ProviderRegistry)
    private readonly registry: ProviderRegistry,
    @Inject(AiCallLogService)
    private readonly callLogs: AiCallLogService,
    @Inject(AiRoutingConfigService)
    private readonly routingConfig: AiRoutingConfigService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  hasRoute(useCase: AiUseCase): boolean {
    return Boolean(this.routingConfig.routing.routes[useCase]);
  }

  supportsWebSearch(useCase: AiUseCase): boolean {
    const route = this.routingConfig.routing.routes[useCase];
    if (!route) return false;
    return [route.primary, ...(route.fallback ?? [])].some((providerId) => {
      const registered = this.registry.get(providerId);
      return Boolean(registered?.adapter.supportsWebSearch?.());
    });
  }

  async execute<T>(options: RouterExecutionOptions<T>): Promise<T> {
    const route = this.routingConfig.routing.routes[options.useCase];
    if (!route) {
      throw serviceUnavailable(
        options.useCase.startsWith('rag.embed.')
          ? 'EMBEDDING_ROUTE_NOT_CONFIGURED'
          : 'AI_CAPABILITY_UNSUPPORTED',
        `Chưa cấu hình route cho use case ${options.useCase}.`,
      );
    }

    const release = await this.acquireDailyCap(options);
    try {
      return await this.executeRoute(options, route);
    } finally {
      release?.();
    }
  }

  private async acquireDailyCap<T>(
    options: RouterExecutionOptions<T>,
  ): Promise<(() => void) | undefined> {
    const householdId = options.context?.householdId;
    if (
      this.config?.get<boolean>('QUOTA_ENFORCED') !== true ||
      !householdId ||
      options.useCase.startsWith('rag.')
    ) {
      return undefined;
    }
    let recent = { total: 0, asr: 0 };
    try {
      recent = await this.callLogs.countRecent(
        householdId,
        new Date(Date.now() - 24 * 60 * 60 * 1000),
      );
    } catch {
      // The cap is abuse protection, not billing: fail open if counting breaks.
    }
    const running = this.inFlight.get(householdId) ?? { total: 0, asr: 0 };
    const isAsr = options.useCase === 'speech.asr';
    if (
      recent.total + running.total >= AI_CALLS_PER_DAY ||
      (isAsr && recent.asr + running.asr >= ASR_CALLS_PER_DAY)
    ) {
      throw new DomainError('AI_DAILY_LIMIT', AI_DAILY_LIMIT_MESSAGE, 429);
    }
    this.inFlight.set(householdId, {
      total: running.total + 1,
      asr: running.asr + (isAsr ? 1 : 0),
    });
    return () => {
      const current = this.inFlight.get(householdId);
      if (!current) return;
      const next = {
        total: Math.max(0, current.total - 1),
        asr: Math.max(0, current.asr - (isAsr ? 1 : 0)),
      };
      if (next.total === 0) this.inFlight.delete(householdId);
      else this.inFlight.set(householdId, next);
    };
  }

  private async executeRoute<T>(
    options: RouterExecutionOptions<T>,
    route: RouteConfig,
  ): Promise<T> {
    const capability = USE_CASE_CAPABILITY[options.useCase];
    const requestId = options.context?.requestId ?? uuidv7();
    const providerIds = [route.primary, ...(route.fallback ?? [])];
    const forbidLocalFallback =
      FORBIDDEN_LOCAL_FALLBACK_USE_CASES[options.useCase] === true;
    let lastError: unknown;
    let fallbackOnResult: T | undefined;

    for (const providerId of providerIds) {
      const registered = this.registry.get(providerId);
      if (!registered) {
        lastError = serviceUnavailable(
          'AI_PROVIDER_UNAVAILABLE',
          `Provider ${providerId} chưa được đăng ký.`,
        );
        continue;
      }
      const { profile, adapter } = registered;
      if (
        forbidLocalFallback &&
        providerId !== route.primary &&
        profile.kind === 'local'
      ) {
        lastError = serviceUnavailable(
          'AI_PROVIDER_UNAVAILABLE',
          `Route ${options.useCase} không được fallback sang provider local.`,
        );
        continue;
      }
      if (!profile.capabilities.includes(capability)) {
        lastError = serviceUnavailable(
          'AI_CAPABILITY_UNSUPPORTED',
          `Provider ${profile.id} không hỗ trợ capability ${capability}.`,
        );
        continue;
      }
      if (
        route.requireDataRegion &&
        profile.dataRegion !== route.requireDataRegion
      ) {
        lastError = serviceUnavailable(
          'AI_DATA_REGION_REQUIRED',
          `Route ${options.useCase} chỉ cho phép dữ liệu ở vùng ${route.requireDataRegion}.`,
        );
        continue;
      }
      const breakerKey = `${options.useCase}:${profile.id}`;
      if (this.breaker.isOpen(breakerKey)) {
        lastError = serviceUnavailable(
          'AI_PROVIDER_UNAVAILABLE',
          `Provider ${profile.id} tạm thời không khả dụng.`,
        );
        continue;
      }

      const maxAttempts =
        1 + Math.max(0, route.maxRetries ?? profile.limits?.maxRetries ?? 0);
      const timeoutMs = route.timeoutMs ?? profile.limits?.timeoutMs ?? 12_000;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const startedAt = Date.now();
        try {
          const result = await withTimeout(
            Promise.resolve().then(() => options.invoke(adapter, profile)),
            timeoutMs,
          );
          this.breaker.recordSuccess(breakerKey);
          const meta = options.metaOf?.(result);
          await this.callLogs.record({
            requestId,
            useCase: options.useCase,
            routeId: options.useCase,
            provider: profile.id,
            model: meta?.model ?? meta?.modelVersion ?? profile.model,
            promptVersion: meta?.promptVersion ?? route.promptVersion,
            policyVersion:
              meta?.policyVersion ?? options.context?.policyVersion,
            kbVersion: meta?.kbVersion ?? options.context?.kbVersion,
            householdId: options.context?.householdId,
            conversationId: options.context?.conversationId,
            diagnosisCaseId: options.context?.diagnosisCaseId,
            status: 'SUCCESS',
            latencyMs: Date.now() - startedAt,
            inputTokens: meta?.usage?.inputTokens,
            outputTokens: meta?.usage?.outputTokens,
          });
          if (options.shouldFallbackOnResult?.(result, profile)) {
            fallbackOnResult ??= result;
            break;
          }
          return result;
        } catch (error) {
          lastError = error;
          this.breaker.recordFailure(breakerKey);
          const code =
            error instanceof DomainError ? error.code : 'AI_PROVIDER_FAILED';
          await this.callLogs.record({
            requestId,
            useCase: options.useCase,
            routeId: options.useCase,
            provider: profile.id,
            model: profile.model,
            promptVersion: route.promptVersion,
            policyVersion: options.context?.policyVersion,
            kbVersion: options.context?.kbVersion,
            householdId: options.context?.householdId,
            conversationId: options.context?.conversationId,
            diagnosisCaseId: options.context?.diagnosisCaseId,
            status: 'FAILED',
            errorCode: code,
            latencyMs: Date.now() - startedAt,
          });
          if (!isRetryable(error) || attempt === maxAttempts) {
            break;
          }
        }
      }
    }

    if (fallbackOnResult !== undefined) {
      return fallbackOnResult;
    }
    if (lastError instanceof DomainError) {
      throw lastError;
    }
    throw serviceUnavailable(
      'AI_PROVIDER_UNAVAILABLE',
      `Không có provider khả dụng cho ${options.useCase}.`,
    );
  }
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            serviceUnavailable(
              'AI_TIMEOUT',
              `Provider AI vượt quá ${timeoutMs}ms.`,
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof DomainError)) return true;
  return RETRYABLE_ERROR_CODES.has(error.code);
}
