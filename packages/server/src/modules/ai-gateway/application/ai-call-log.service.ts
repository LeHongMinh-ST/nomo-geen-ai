import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { redactPii } from '../../../shared/safety/redact.js';

export interface AiCallLogInput {
  requestId: string;
  useCase: string;
  routeId?: string;
  provider: string;
  model: string;
  promptVersion?: string;
  policyVersion?: string;
  kbVersion?: string;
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
          requestId: redactPii(input.requestId),
          useCase: redactPii(input.useCase),
          routeId: input.routeId ? redactPii(input.routeId) : null,
          provider: redactPii(input.provider),
          model: redactPii(input.model),
          promptVersion: input.promptVersion
            ? redactPii(input.promptVersion)
            : null,
          policyVersion: input.policyVersion
            ? redactPii(input.policyVersion)
            : null,
          kbVersion: input.kbVersion ? redactPii(input.kbVersion) : null,
          householdId: input.householdId ?? null,
          conversationId: input.conversationId ?? null,
          diagnosisCaseId: input.diagnosisCaseId ?? null,
          status: input.status,
          errorCode: input.errorCode ? redactPii(input.errorCode) : null,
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
