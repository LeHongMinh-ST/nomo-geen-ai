import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiCapability, ProviderKind } from '../domain/ai-capabilities.js';
import type { ProviderAdapter } from '../domain/ai-provider.adapter.js';
import type { ProviderProfile } from '../domain/ai-routing.types.js';
import { AiRoutingConfigService } from '../infrastructure/config/ai-routing.config.js';
import { DeepSeekProvider } from '../infrastructure/deepseek.provider.js';
import { LocalAiProvider } from '../infrastructure/local-ai.provider.js';
import { LocalRerankerProvider } from '../infrastructure/local-reranker.provider.js';
import { OnnxVisionProvider } from '../infrastructure/onnx-vision.provider.js';
import { OpenAiCompatibleProvider } from '../infrastructure/openai-compatible.provider.js';
import { VoyageEmbeddingProvider } from '../infrastructure/voyage-embedding.provider.js';

const CAPABILITY_METHOD: Record<AiCapability, keyof ProviderAdapter> = {
  'llm.answer': 'generateAnswer',
  'intent.extract': 'extract',
  'vision.analyze': 'analyze',
  'tool.plan': 'plan',
  'embedding.document': 'embed',
  'embedding.query': 'embed',
  'rerank.search': 'rerank',
  'asr.transcribe': 'transcribe',
  'tts.synthesize': 'synthesize',
};

export interface RegisteredProvider {
  profile: ProviderProfile;
  adapter: ProviderAdapter;
}

@Injectable()
export class ProviderRegistry implements OnModuleInit, OnModuleDestroy {
  private readonly providers = new Map<string, RegisteredProvider>();
  private readonly onnxProviders: OnnxVisionProvider[] = [];
  private readonly startupChecks: Promise<void>[] = [];

  constructor(config: ConfigService, routingConfig: AiRoutingConfigService) {
    const routing = routingConfig.routing;
    for (const profile of routing.providers) {
      const adapter: ProviderAdapter = createProviderAdapter(config, profile);
      if (profile.kind === 'onnx') {
        const onnxProvider = adapter as OnnxVisionProvider;
        const ready = onnxProvider.whenReady();
        ready.catch(() => undefined);
        this.startupChecks.push(ready);
        this.onnxProviders.push(onnxProvider);
      }
      for (const capability of profile.capabilities) {
        const method = CAPABILITY_METHOD[capability];
        if (typeof adapter[method] !== 'function') {
          throw new Error(
            `Provider ${profile.id} khai báo ${capability} nhưng adapter ${profile.kind} thiếu method ${String(method)}.`,
          );
        }
      }
      this.providers.set(profile.id, { profile, adapter });
    }

    for (const [useCase, route] of Object.entries(routing.routes)) {
      if (!route) continue;
      for (const providerId of [route.primary, ...(route.fallback ?? [])]) {
        if (!this.providers.has(providerId)) {
          throw new Error(
            `Route ${useCase} tham chiếu provider chưa được đăng ký: ${providerId}.`,
          );
        }
      }
    }
  }

  async onModuleInit(): Promise<void> {
    await Promise.all(this.startupChecks);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.onnxProviders.map((provider) => provider.close()));
  }

  get(providerId: string): RegisteredProvider | undefined {
    return this.providers.get(providerId);
  }

  findProvidersByCapability(capability: AiCapability): RegisteredProvider[] {
    return [...this.providers.values()].filter(({ profile }) =>
      profile.capabilities.includes(capability),
    );
  }
}

function createProviderAdapter(
  config: ConfigService,
  profile: ProviderProfile,
): ProviderAdapter {
  const kind: ProviderKind = profile.kind;
  switch (kind) {
    case 'local':
      return new LocalAiProvider(config, profile);
    case 'openai-compatible':
      return new OpenAiCompatibleProvider(config, profile);
    case 'deepseek':
      return new DeepSeekProvider(config, profile);
    case 'voyage':
      return new VoyageEmbeddingProvider(config, profile);
    case 'local-reranker':
      return new LocalRerankerProvider();
    case 'onnx':
      return new OnnxVisionProvider(config, profile);
  }
}
