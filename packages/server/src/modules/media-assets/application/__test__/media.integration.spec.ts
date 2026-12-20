import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import { LocalMediaStorage } from '../../infrastructure/local-media.storage.js';
import { PrismaMediaRepository } from '../../infrastructure/prisma-media.repository.js';
import { MediaService } from '../media.service.js';
import { MediaCleanupScheduler } from '../media-cleanup.scheduler.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(4),
]);

describeDb('Media TTL/cleanup/signed URL integration', () => {
  let rawClient: PrismaClient;
  let prisma: PrismaService;
  let mediaDir: string;
  let media: MediaService;
  let scheduler: MediaCleanupScheduler;
  let householdId: string;
  let currentNow: Date;
  const clock = { now: () => currentNow };

  beforeAll(async () => {
    rawClient = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await rawClient.$connect();
    prisma = rawClient as unknown as PrismaService;
  });

  afterAll(async () => {
    await rawClient.$disconnect();
  });

  beforeEach(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'nomo-media-it-'));
    householdId = uuidv7();
    currentNow = new Date('2026-12-20T00:00:00.000Z');
    const config = new ConfigService({
      MEDIA_DIR: mediaDir,
      MEDIA_SIGNING_SECRET: 'test-media-secret-16chars',
      MEDIA_MAX_IMAGE_BYTES: 64,
      MEDIA_MAX_AUDIO_BYTES: 128,
      MEDIA_DIAGNOSIS_TTL_DAYS: 30,
      MEDIA_AUDIO_TTL_HOURS: 24,
      MEDIA_NEWS_TTL_DAYS: 365,
      MEDIA_CLEANUP_ENABLED: false,
    });
    const repo = new PrismaMediaRepository(prisma);
    const storage = new LocalMediaStorage(config);
    media = new MediaService(repo, storage, config, clock);
    scheduler = new MediaCleanupScheduler(media, config);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.mediaAsset.deleteMany({
      where: { ownerHouseholdId: householdId },
    });
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('persists valid image/audio, rejects bad magic/MIME/size and enforces signed URL expiry', async () => {
    const image = await media.upload(householdId, 'DIAGNOSIS_PHOTO', {
      data: PNG,
      mime: 'image/png',
    });
    expect(
      await prisma.mediaAsset.count({
        where: { ownerHouseholdId: householdId },
      }),
    ).toBe(1);
    expect(image.status).toBe('READY');

    const audio = await media.upload(householdId, 'CAPTURE_AUDIO', {
      data: WAV,
      mime: 'audio/wav',
    });
    expect(audio.mime).toBe('audio/wav');

    await expect(
      media.upload(householdId, 'DIAGNOSIS_PHOTO', {
        data: Buffer.from('not an image'),
        mime: 'image/png',
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_UNSUPPORTED_IMAGE' });
    await expect(
      media.upload(householdId, 'DIAGNOSIS_PHOTO', {
        data: Buffer.concat([PNG, Buffer.alloc(80)]),
        mime: 'image/png',
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_TOO_LARGE' });
    await expect(
      media.upload(householdId, 'CAPTURE_AUDIO', {
        data: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]),
        mime: 'audio/wav',
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_MIME_MISMATCH' });
    expect(
      await prisma.mediaAsset.count({
        where: { ownerHouseholdId: householdId },
      }),
    ).toBe(2);

    const signed = await media.getSignedUrl(householdId, image.mediaId);
    const url = new URL(signed.url, 'http://localhost');
    const expires = url.searchParams.get('expires') ?? '';
    const token = url.searchParams.get('token') ?? '';
    const content = await media.readSignedContent(
      image.mediaId,
      expires,
      token,
    );
    expect(content.mime).toBe('image/png');
    expect(content.data.equals(PNG)).toBe(true);
    await expect(
      media.readSignedContent(image.mediaId, expires, `${token}tampered`),
    ).rejects.toMatchObject({
      code: 'MEDIA_SIGNATURE_INVALID',
      httpStatus: 403,
    });

    currentNow = new Date(currentNow.getTime() + 11 * 60_000);
    await expect(
      media.readSignedContent(image.mediaId, expires, token),
    ).rejects.toMatchObject({
      code: 'MEDIA_SIGNATURE_EXPIRED',
      httpStatus: 403,
    });
  });

  it('cleanup job expires image/audio past TTL, removes files and leaves fresh assets intact', async () => {
    const expiredImage = await media.upload(householdId, 'DIAGNOSIS_PHOTO', {
      data: PNG,
      mime: 'image/png',
    });
    const expiredAudio = await media.upload(householdId, 'CAPTURE_AUDIO', {
      data: WAV,
      mime: 'audio/wav',
    });
    const fresh = await media.upload(householdId, 'DIAGNOSIS_PHOTO', {
      data: PNG,
      mime: 'image/png',
    });
    await prisma.mediaAsset.updateMany({
      where: { id: { in: [expiredImage.mediaId, expiredAudio.mediaId] } },
      data: { ttlAt: new Date(currentNow.getTime() - 1_000) },
    });
    const expiredImageRow = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: expiredImage.mediaId },
    });
    const expiredAudioRow = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: expiredAudio.mediaId },
    });
    const freshRow = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: fresh.mediaId },
    });

    const result = await scheduler.tick();
    expect(result.expired).toBe(2);
    expect(result.mediaIds.sort()).toEqual(
      [expiredImage.mediaId, expiredAudio.mediaId].sort(),
    );
    expect(
      (
        await prisma.mediaAsset.findUniqueOrThrow({
          where: { id: expiredImage.mediaId },
        })
      ).status,
    ).toBe('EXPIRED');
    expect(
      (
        await prisma.mediaAsset.findUniqueOrThrow({
          where: { id: expiredAudio.mediaId },
        })
      ).status,
    ).toBe('EXPIRED');
    expect(
      (
        await prisma.mediaAsset.findUniqueOrThrow({
          where: { id: fresh.mediaId },
        })
      ).status,
    ).toBe('READY');
    const storage = new LocalMediaStorage(
      new ConfigService({ MEDIA_DIR: mediaDir }),
    );
    await expect(storage.read(expiredImageRow.storageKey)).rejects.toThrow();
    await expect(storage.read(expiredAudioRow.storageKey)).rejects.toThrow();
    await expect(storage.read(freshRow.storageKey)).resolves.toEqual(PNG);
  });
});
