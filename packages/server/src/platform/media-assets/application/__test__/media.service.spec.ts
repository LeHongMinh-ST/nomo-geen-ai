import { ConfigService } from '@nestjs/config';
import type { MediaAsset } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MediaRepository } from '../../domain/media.repository.js';
import type { LocalMediaStorage } from '../../infrastructure/local-media.storage.js';
import { MediaService } from '../media.service.js';
import { MediaCleanupScheduler } from '../media-cleanup.scheduler.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const FIXED_NOW = new Date('2026-12-20T00:00:00.000Z');

function makeMediaHarness() {
  let currentNow = new Date(FIXED_NOW.getTime());
  const clock = { now: () => currentNow };
  const config = new ConfigService({
    MEDIA_MAX_IMAGE_BYTES: 32,
    MEDIA_MAX_AUDIO_BYTES: 64,
    MEDIA_DIAGNOSIS_TTL_DAYS: 30,
    MEDIA_AUDIO_TTL_HOURS: 24,
    MEDIA_NEWS_TTL_DAYS: 365,
    MEDIA_SIGNING_SECRET: 'test-media-secret-16chars',
    MEDIA_CLEANUP_ENABLED: false,
  });
  const rows = new Map<string, MediaAsset>();
  const files = new Map<string, Buffer>();
  let seq = 0;
  const repo: MediaRepository = {
    async create(input) {
      seq += 1;
      const now = clock.now();
      const row = {
        id: `00000000-0000-7000-8000-${String(seq).padStart(12, '0')}`,
        ownerHouseholdId: input.ownerHouseholdId,
        purpose: input.purpose,
        mime: input.mime,
        sizeBytes: input.sizeBytes,
        checksum: input.checksum,
        storageKey: input.storageKey,
        originalName: input.originalName ?? null,
        status: input.status,
        ttlAt: input.ttlAt,
        createdAt: now,
        updatedAt: now,
      } as MediaAsset;
      rows.set(row.id, row);
      return row;
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async findExpiredReady(now, limit) {
      return [...rows.values()]
        .filter(
          (row) => row.status === 'READY' && row.ttlAt && row.ttlAt <= now,
        )
        .slice(0, limit);
    },
    async setStatus(id, status) {
      const row = rows.get(id);
      if (!row) throw new Error('missing row');
      const updated = { ...row, status } as MediaAsset;
      rows.set(id, updated);
      return updated;
    },
  };
  const storage = {
    save: vi.fn(async (key: string, data: Buffer) => {
      files.set(key, data);
    }),
    read: vi.fn(async (key: string) => {
      const data = files.get(key);
      if (!data) throw new Error('missing file');
      return data;
    }),
    remove: vi.fn(async (key: string) => {
      files.delete(key);
    }),
  } as unknown as LocalMediaStorage;
  const service = new MediaService(repo, storage, config, clock);
  return {
    service,
    config,
    rows,
    files,
    repo,
    storage,
    now: () => currentNow,
    advanceMs: (ms: number) => {
      currentNow = new Date(currentNow.getTime() + ms);
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('MediaService upload validation', () => {
  it('rejects oversized image/audio before saving', async () => {
    const { service, storage } = makeMediaHarness();
    await expect(
      service.upload('h1', 'DIAGNOSIS_PHOTO', {
        data: Buffer.concat([PNG, Buffer.alloc(40)]),
        mime: 'image/png',
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_TOO_LARGE', httpStatus: 400 });
    await expect(
      service.upload('h1', 'CAPTURE_AUDIO', {
        data: Buffer.concat([
          Buffer.from('RIFF'),
          Buffer.alloc(4),
          Buffer.from('WAVE'),
          Buffer.alloc(60),
        ]),
        mime: 'audio/wav',
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_TOO_LARGE', httpStatus: 400 });
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('rejects mismatched MIME/magic bytes without writing storage or DB', async () => {
    const { service, storage, rows } = makeMediaHarness();
    await expect(
      service.upload('h1', 'DIAGNOSIS_PHOTO', {
        data: Buffer.from('not an image'),
        mime: 'image/png',
      }),
    ).rejects.toMatchObject({
      code: 'MEDIA_UNSUPPORTED_IMAGE',
      httpStatus: 422,
    });
    await expect(
      service.upload('h1', 'DIAGNOSIS_PHOTO', {
        data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]),
        mime: 'image/png',
      }),
    ).rejects.toMatchObject({
      code: 'MEDIA_MIME_MISMATCH',
      httpStatus: 422,
    });
    await expect(
      service.upload('h1', 'CAPTURE_AUDIO', {
        data: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]),
        mime: 'audio/wav',
      }),
    ).rejects.toMatchObject({
      code: 'MEDIA_MIME_MISMATCH',
      httpStatus: 422,
    });
    expect(storage.save).not.toHaveBeenCalled();
    expect(rows.size).toBe(0);
  });
});

describe('MediaService cleanup and signed URL expiry', () => {
  it('expires assets past TTL and removes their files via cleanup scheduler', async () => {
    const { service, config, rows, storage, now } = makeMediaHarness();
    const fresh = await service.upload('h1', 'DIAGNOSIS_PHOTO', {
      data: PNG,
      mime: 'image/png',
    });
    const expired = await service.upload('h1', 'DIAGNOSIS_PHOTO', {
      data: PNG,
      mime: 'image/png',
    });
    const expiredRow = rows.get(expired.mediaId);
    const freshRow = rows.get(fresh.mediaId);
    if (!expiredRow || !freshRow) throw new Error('missing uploaded row');
    rows.set(expired.mediaId, {
      ...expiredRow,
      ttlAt: new Date(now().getTime() - 1_000),
    });

    const scheduler = new MediaCleanupScheduler(service, config);
    const result = await scheduler.tick();

    expect(result.expired).toBe(1);
    expect(result.mediaIds).toEqual([expired.mediaId]);
    expect(rows.get(expired.mediaId)?.status).toBe('EXPIRED');
    expect(rows.get(fresh.mediaId)?.status).toBe('READY');
    expect(rows.get(fresh.mediaId)?.ttlAt?.getTime()).toBeGreaterThan(
      now().getTime(),
    );
    const remove = vi.mocked(storage.remove);
    expect(remove).toHaveBeenCalledWith(expiredRow.storageKey);
    expect(remove).not.toHaveBeenCalledWith(freshRow.storageKey);
  });

  it('keeps an expired asset READY when file removal fails so cleanup retries', async () => {
    const { service, rows, storage, now } = makeMediaHarness();
    const expired = await service.upload('h1', 'DIAGNOSIS_PHOTO', {
      data: PNG,
      mime: 'image/png',
    });
    const row = rows.get(expired.mediaId);
    if (!row) throw new Error('missing uploaded row');
    rows.set(expired.mediaId, {
      ...row,
      ttlAt: new Date(now().getTime() - 1_000),
    });
    vi.mocked(storage.remove).mockRejectedValueOnce(
      new Error('storage remove failed'),
    );

    await expect(service.cleanupExpired()).rejects.toThrow(
      'storage remove failed',
    );
    expect(rows.get(expired.mediaId)?.status).toBe('READY');

    const retried = await service.cleanupExpired();
    expect(retried).toEqual({ expired: 1, mediaIds: [expired.mediaId] });
    expect(rows.get(expired.mediaId)?.status).toBe('EXPIRED');
  });

  it('serves valid signed URL and rejects expired or tampered signature', async () => {
    const { service, advanceMs, now } = makeMediaHarness();
    const asset = await service.upload('h1', 'DIAGNOSIS_PHOTO', {
      data: PNG,
      mime: 'image/png',
    });
    const signed = await service.getSignedUrl('h1', asset.mediaId);
    const url = new URL(signed.url, 'http://localhost');
    const expires = url.searchParams.get('expires') ?? '';
    const token = url.searchParams.get('token') ?? '';

    const content = await service.readSignedContent(
      asset.mediaId,
      expires,
      token,
    );
    expect(content.mime).toBe('image/png');
    expect(content.data.equals(PNG)).toBe(true);

    await expect(
      service.readSignedContent(asset.mediaId, expires, `${token}bad`),
    ).rejects.toMatchObject({
      code: 'MEDIA_SIGNATURE_INVALID',
      httpStatus: 403,
    });

    const issuedAt = now().getTime();
    advanceMs(11 * 60_000);
    await expect(
      service.readSignedContent(asset.mediaId, expires, token),
    ).rejects.toMatchObject({
      code: 'MEDIA_SIGNATURE_EXPIRED',
      httpStatus: 403,
    });
    await expect(
      service.readSignedContent(asset.mediaId, String(issuedAt - 1), token),
    ).rejects.toMatchObject({
      code: 'MEDIA_SIGNATURE_EXPIRED',
      httpStatus: 403,
    });
  });

  it('expires lazily on read and removes the stored file', async () => {
    const { service, rows, storage, now } = makeMediaHarness();
    const asset = await service.upload('h1', 'CAPTURE_AUDIO', {
      data: Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.alloc(4),
        Buffer.from('WAVE'),
        Buffer.alloc(4),
      ]),
      mime: 'audio/wav',
    });
    const row = rows.get(asset.mediaId);
    if (!row) throw new Error('missing row');
    rows.set(asset.mediaId, {
      ...row,
      ttlAt: new Date(now().getTime() - 1_000),
    });

    const viewed = await service.getAsset('h1', asset.mediaId);
    expect(viewed.status).toBe('EXPIRED');
    expect(storage.remove).toHaveBeenCalledWith(row.storageKey);
  });
});
