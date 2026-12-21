import { Injectable } from '@nestjs/common';
import { type AccountRole, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';

export interface KnowledgeAuditInput {
  action: string;
  actorId: string;
  actorRole: AccountRole;
  targetId?: string | null;
  metadata: Record<string, unknown>;
}

@Injectable()
export class KnowledgeAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: KnowledgeAuditInput): Promise<void> {
    await this.prisma.knowledgeAuditLog.create({
      data: {
        id: uuidv7(),
        action: input.action,
        actorId: input.actorId,
        actorRole: input.actorRole,
        targetId: input.targetId ?? null,
        metadata: input.metadata as Prisma.InputJsonValue,
      },
    });
  }
}
