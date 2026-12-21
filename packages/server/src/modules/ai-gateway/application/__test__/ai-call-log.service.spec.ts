import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import { AiCallLogService } from '../ai-call-log.service.js';

describe('AiCallLogService privacy policy', () => {
  it('redacts PII before persisting metadata and keeps audit versions', async () => {
    const create = vi.fn(async () => ({}));
    const service = new AiCallLogService({
      aiCallLog: { create },
    } as unknown as PrismaService);

    await service.record({
      requestId: 'req-0912345678',
      useCase: 'assistant.answer',
      routeId: 'assistant.answer',
      provider: 'local',
      model: 'lan@example.com',
      promptVersion: 'prompt.v1',
      policyVersion: 'assistant.mvp1.1',
      kbVersion: 'kb-eval@1',
      householdId: '01900000-0000-7000-8000-000000000001',
      status: 'FAILED',
      errorCode: 'Liên hệ 0912345678',
      latencyMs: 12,
    });

    expect(create).toHaveBeenCalledTimes(1);
    const data = create.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(data.requestId).toBe('req-[phone]');
    expect(data.model).toBe('[email]');
    expect(data.errorCode).toBe('Liên hệ [phone]');
    expect(data.policyVersion).toBe('assistant.mvp1.1');
    expect(data.kbVersion).toBe('kb-eval@1');
    expect(JSON.stringify(data)).not.toContain('0912345678');
    expect(JSON.stringify(data)).not.toContain('lan@example.com');
  });
});
