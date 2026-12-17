import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/utils/uuid-v7.js';
import type {
  CreateMediaAssetInput,
  MediaRepository,
} from '../domain/media.repository.js';

@Injectable()
export class PrismaMediaRepository implements MediaRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateMediaAssetInput) {
    return this.prisma.mediaAsset.create({
      data: {
        id: uuidv7(),
        ownerHouseholdId: input.ownerHouseholdId,
        purpose: input.purpose,
        mime: input.mime,
        sizeBytes: input.sizeBytes,
        checksum: input.checksum,
        storageKey: input.storageKey,
        originalName: input.originalName,
        status: input.status,
        ttlAt: input.ttlAt,
      },
    });
  }

  findById(id: string) {
    return this.prisma.mediaAsset.findUnique({ where: { id } });
  }

  findExpiredReady(now: Date, limit: number) {
    return this.prisma.mediaAsset.findMany({
      where: { status: 'READY', ttlAt: { lte: now } },
      orderBy: { ttlAt: 'asc' },
      take: limit,
    });
  }

  setStatus(id: string, status: Prisma.MediaAssetUpdateInput['status']) {
    return this.prisma.mediaAsset.update({
      where: { id },
      data: { status },
    });
  }
}
