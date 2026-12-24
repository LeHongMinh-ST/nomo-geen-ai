import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import { AiCallLogService } from '../ai-call-log.service.js';

describe('AiCallLogService privacy policy', () => {
  it('counts recent calls excluding rag.* and counts ASR separately', async () => {
    const groupBy = vi.fn(async () => [
      { useCase: 'assistant.answer', _count: { _all: 120 } },
      { useCase: 'speech.asr', _count: { _all: 55 } },
      { useCase: 'diagnosis.vision', _count: { _all: 25 } },
    ]);
    const service = new AiCallLogService({
      aiCallLog: { groupBy },
    } as unknown as PrismaService);
    const since = new Date('2026-12-23T03:00:00.000Z');

    await expect(service.countRecent('household-1', since)).resolves.toEqual({
      total: 200,
      asr: 55,
    });
    expect(groupBy).toHaveBeenCalledWith({
      by: ['useCase'],
      where: {
        householdId: 'household-1',
        createdAt: { gte: since },
        NOT: { useCase: { startsWith: 'rag.' } },
      },
      _count: { _all: true },
    });
  });

  it('returns zero counts instead of blocking when counting fails', async () => {
    const service = new AiCallLogService({
      aiCallLog: { groupBy: vi.fn().mockRejectedValue(new Error('db down')) },
    } as unknown as PrismaService);
    await expect(
      service.countRecent('household-1', new Date()),
    ).resolves.toEqual({ total: 0, asr: 0 });
  });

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
