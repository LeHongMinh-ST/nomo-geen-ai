import type { MediaAsset, MediaPurpose, MediaStatus } from '@prisma/client';

export const MEDIA_REPOSITORY = Symbol('MEDIA_REPOSITORY');

export interface CreateMediaAssetInput {
  ownerHouseholdId: string;
  purpose: MediaPurpose;
  mime: string;
  sizeBytes: number;
  checksum: string;
  storageKey: string;
  originalName?: string;
  status: MediaStatus;
  ttlAt: Date | null;
}

export interface MediaRepository {
  create(input: CreateMediaAssetInput): Promise<MediaAsset>;
  findById(id: string): Promise<MediaAsset | null>;
  findExpiredReady(now: Date, limit: number): Promise<MediaAsset[]>;
  setStatus(id: string, status: MediaStatus): Promise<MediaAsset>;
}
