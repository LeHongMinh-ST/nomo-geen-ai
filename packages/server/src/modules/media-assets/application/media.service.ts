import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MediaAsset, MediaPurpose } from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import {
  badRequest,
  forbidden,
  notFound,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { sha256Hex } from '../../../shared/text/text.util.js';
import {
  MEDIA_REPOSITORY,
  type MediaRepository,
} from '../domain/media.repository.js';
import { validateMediaUpload } from '../domain/media-policy.js';
import { LocalMediaStorage } from '../infrastructure/local-media.storage.js';

const SIGNED_URL_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class MediaService {
  constructor(
    @Inject(MEDIA_REPOSITORY) private readonly repo: MediaRepository,
    private readonly storage: LocalMediaStorage,
    private readonly config: ConfigService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async upload(
    householdId: string,
    purpose: MediaPurpose,
    file: { data: Buffer; mime: string; originalName?: string },
    sizeLimit?: number,
  ) {
    const max =
      purpose === 'CAPTURE_AUDIO'
        ? (this.config.get<number>('MEDIA_MAX_AUDIO_BYTES') ?? 10_485_760)
        : (this.config.get<number>('MEDIA_MAX_IMAGE_BYTES') ?? 5_242_880);
    if (file.data.length > (sizeLimit ?? max)) {
      throw badRequest(
        'MEDIA_TOO_LARGE',
        `Tệp vượt quá giới hạn ${Math.round((sizeLimit ?? max) / 1024 / 1024)}MB.`,
      );
    }
    const validated = validateMediaUpload({
      purpose,
      mime: file.mime,
      data: file.data,
    });
    const checksum = sha256Hex(file.data);
    const id = uuidv7();
    const storageKey = `${householdId}/${id}.${validated.extension}`;
    const ttlAt = this.ttlFor(purpose);
    await this.storage.save(storageKey, file.data);
    try {
      const asset = await this.repo.create({
        ownerHouseholdId: householdId,
        purpose,
        mime: validated.mime,
        sizeBytes: file.data.length,
        checksum,
        storageKey,
        originalName: file.originalName,
        status: 'READY',
        ttlAt,
      });
      return this.present(asset);
    } catch (error) {
      await this.storage.remove(storageKey);
      throw error;
    }
  }

  async getAsset(householdId: string, id: string) {
    const asset = await this.requireOwned(householdId, id);
    const current = await this.expireIfNeeded(asset);
    return this.present(current);
  }

  async getSignedUrl(householdId: string, id: string) {
    const asset = await this.requireOwned(householdId, id);
    const current = await this.expireIfNeeded(asset);
    this.assertReady(current);
    const expires = this.clock.now().getTime() + SIGNED_URL_TTL_MS;
    const token = this.sign(current.id, expires);
    return {
      mediaId: current.id,
      url: `/api/v1/media-assets/${current.id}/content?expires=${expires}&token=${token}`,
      expiresAt: new Date(expires).toISOString(),
    };
  }

  async readSignedContent(
    id: string,
    expires: string,
    token: string,
  ): Promise<{ data: Buffer; mime: string }> {
    const expiresAt = Number(expires);
    if (!Number.isFinite(expiresAt) || expiresAt < this.clock.now().getTime()) {
      throw forbidden('MEDIA_SIGNATURE_EXPIRED', 'Liên kết media đã hết hạn.');
    }
    const expected = this.sign(id, expiresAt);
    const actualBuffer = Buffer.from(token);
    const expectedBuffer = Buffer.from(expected);
    if (
      actualBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(actualBuffer, expectedBuffer)
    ) {
      throw forbidden('MEDIA_SIGNATURE_INVALID', 'Chữ ký media không hợp lệ.');
    }
    const asset = await this.repo.findById(id);
    if (!asset) throw notFound('MEDIA_NOT_FOUND', 'Không tìm thấy media.');
    const current = await this.expireIfNeeded(asset);
    this.assertReady(current);
    return {
      data: await this.storage.read(current.storageKey),
      mime: current.mime,
    };
  }

  async readForHousehold(
    householdId: string,
    id: string,
  ): Promise<{ asset: MediaAsset; data: Buffer }> {
    const asset = await this.requireOwned(householdId, id);
    const current = await this.expireIfNeeded(asset);
    this.assertReady(current);
    return {
      asset: current,
      data: await this.storage.read(current.storageKey),
    };
  }

  async assertOwnedReady(householdId: string, ids: string[]) {
    const assets: MediaAsset[] = [];
    for (const id of ids) {
      const asset = await this.requireOwned(householdId, id);
      const current = await this.expireIfNeeded(asset);
      this.assertReady(current);
      assets.push(current);
    }
    return assets;
  }

  private async requireOwned(
    householdId: string,
    id: string,
  ): Promise<MediaAsset> {
    const asset = await this.repo.findById(id);
    if (!asset) throw notFound('MEDIA_NOT_FOUND', 'Không tìm thấy media.');
    if (asset.ownerHouseholdId !== householdId) {
      throw forbidden(
        'MEDIA_FORBIDDEN',
        'Bạn không có quyền truy cập media này.',
      );
    }
    return asset;
  }

  async cleanupExpired(
    now = this.clock.now(),
  ): Promise<{ expired: number; mediaIds: string[] }> {
    const assets = await this.repo.findExpiredReady(now, 200);
    const mediaIds: string[] = [];
    for (const asset of assets) {
      await this.storage.remove(asset.storageKey);
      await this.repo.setStatus(asset.id, 'EXPIRED');
      mediaIds.push(asset.id);
    }
    return { expired: mediaIds.length, mediaIds };
  }

  private async expireIfNeeded(asset: MediaAsset): Promise<MediaAsset> {
    if (
      asset.status === 'READY' &&
      asset.ttlAt &&
      asset.ttlAt < this.clock.now()
    ) {
      await this.storage.remove(asset.storageKey);
      return this.repo.setStatus(asset.id, 'EXPIRED');
    }
    return asset;
  }

  private assertReady(asset: MediaAsset): void {
    if (asset.status !== 'READY') {
      throw unprocessable(
        asset.status === 'EXPIRED' ? 'MEDIA_EXPIRED' : 'MEDIA_NOT_READY',
        asset.status === 'EXPIRED'
          ? 'Media đã hết hạn lưu trữ.'
          : 'Media chưa sẵn sàng để sử dụng.',
      );
    }
  }

  private ttlFor(purpose: MediaPurpose): Date | null {
    const days = (configValue: string, fallback: number) =>
      (this.config.get<number>(configValue) ?? fallback) * 24 * 60 * 60 * 1000;
    if (purpose === 'CAPTURE_AUDIO') {
      return new Date(
        this.clock.now().getTime() +
          (this.config.get<number>('MEDIA_AUDIO_TTL_HOURS') ?? 24) *
            60 *
            60 *
            1000,
      );
    }
    if (purpose === 'NEWS_COVER') {
      return new Date(
        this.clock.now().getTime() + days('MEDIA_NEWS_TTL_DAYS', 365),
      );
    }
    return new Date(
      this.clock.now().getTime() + days('MEDIA_DIAGNOSIS_TTL_DAYS', 30),
    );
  }

  private sign(id: string, expires: number): string {
    const secret =
      this.config.get<string>('MEDIA_SIGNING_SECRET') ??
      'nomo-green-local-media-secret-change-me';
    return createHmac('sha256', secret)
      .update(`${id}:${expires}`)
      .digest('hex');
  }

  private present(asset: MediaAsset) {
    return {
      mediaId: asset.id,
      purpose: asset.purpose,
      mime: asset.mime,
      sizeBytes: asset.sizeBytes,
      checksum: asset.checksum,
      originalName: asset.originalName,
      status: asset.status,
      ttlAt: asset.ttlAt,
      createdAt: asset.createdAt,
    };
  }
}
