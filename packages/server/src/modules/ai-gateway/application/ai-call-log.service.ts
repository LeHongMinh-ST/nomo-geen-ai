import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';

export interface AiCallLogInput {
  requestId: string;
  useCase: string;
  routeId?: string;
  provider: string;
  model: string;
  promptVersion?: string;
  householdId?: string;
  conversationId?: string;
  diagnosisCaseId?: string;
  status: 'SUCCESS' | 'FAILED';
  errorCode?: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
}

@Injectable()
export class AiCallLogService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AiCallLogInput): Promise<void> {
    try {
      await this.prisma.aiCallLog.create({
        data: {
          requestId: input.requestId,
          useCase: input.useCase,
          routeId: input.routeId ?? null,
          provider: input.provider,
          model: input.model,
          promptVersion: input.promptVersion ?? null,
          householdId: input.householdId ?? null,
          conversationId: input.conversationId ?? null,
          diagnosisCaseId: input.diagnosisCaseId ?? null,
          status: input.status,
          errorCode: input.errorCode ?? null,
          latencyMs: input.latencyMs,
          inputTokens: input.inputTokens ?? null,
          outputTokens: input.outputTokens ?? null,
          costUsd: input.costUsd ?? null,
        },
      });
    } catch {
      // Telemetry không được phép làm hỏng request nghiệp vụ.
    }
  }
}
