import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { AiRoutingConfigService } from '../../infrastructure/config/ai-routing.config.js';
import type { AiCallLogService } from '../ai-call-log.service.js';
import { AiGatewayService } from '../ai-gateway.service.js';
import { ModelRouterService } from '../model-router.service.js';
import { ProviderRegistry } from '../provider-registry.service.js';

describe('AiGatewayService with dynamic local registry', () => {
  it('resolves capabilities via router and logs successful calls', async () => {
    const config = new ConfigService({
      AI_PROVIDER: 'local',
      AI_MODEL: 'local-extractive-v1',
      AI_VISION_MODEL: 'local-vision-v1',
      AI_TIMEOUT_MS: 5000,
    });
    const routingConfig = new AiRoutingConfigService(config);
    const registry = new ProviderRegistry(config, routingConfig);
    const callLogs = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AiCallLogService;
    const router = new ModelRouterService(registry, callLogs, routingConfig);
    const gateway = new AiGatewayService(router);

    const result = await gateway.generateAnswer({
      question: 'Sâu tơ?',
      knowledge: [
        {
          id: 'kb-1',
          version: 1,
          title: 'Phòng trừ sâu tơ',
          summary: 'Bắt sâu thủ công',
          excerpt: 'Kiểm tra mặt dưới lá.',
          kind: 'PEST_DISEASE',
        },
      ],
    });

    expect(result.conclusion).toContain('Phòng trừ sâu tơ');
    expect(callLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        useCase: 'assistant.answer',
        provider: 'primary',
        status: 'SUCCESS',
      }),
    );
  });

  it('fails closed when capability route is not configured', async () => {
    const config = new ConfigService({ AI_PROVIDER: 'local' });
    const routingConfig = new AiRoutingConfigService(config);
    const registry = new ProviderRegistry(config, routingConfig);
    const callLogs = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AiCallLogService;
    const router = new ModelRouterService(registry, callLogs, routingConfig);
    const gateway = new AiGatewayService(router);

    await expect(
      gateway.embed({ texts: ['sâu tơ'], purpose: 'query' }),
    ).rejects.toMatchObject({ code: 'EMBEDDING_ROUTE_NOT_CONFIGURED' });
  });
});
