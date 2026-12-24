import multipart from '@fastify/multipart';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { SpeechController } from '../../../../platform/speech/api/speech.controller.js';
import { SpeechService } from '../../../../platform/speech/application/speech.service.js';
import type { AuthenticatedActor } from '../../../../shared/auth/auth.types.js';
import { configureApp } from '../../../../shared/config/configure-app.js';
import { MediaService } from '../../application/media.service.js';
import { MediaController } from '../media.controller.js';

const media = { upload: vi.fn() };
const speech = { transcribeUpload: vi.fn() };
let app: NestFastifyApplication;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [MediaController, SpeechController],
    providers: [
      { provide: MediaService, useValue: media },
      { provide: SpeechService, useValue: speech },
    ],
  }).compile();
  app = moduleRef.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter(),
  );
  await app.register(multipart, {
    limits: {
      fileSize: 16,
      files: 1,
    },
  });
  configureApp(app);
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', async (req) => {
    const actor: AuthenticatedActor = {
      accountId: '00000000-0000-7000-8000-000000000001',
      householdId: '00000000-0000-7000-8000-000000000002',
      role: 'USER',
      sessionId: '00000000-0000-7000-8000-000000000003',
    };
    Object.assign(req, { user: actor });
  });
  await app.init();
  await fastify.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  media.upload.mockReset();
  speech.transcribeUpload.mockReset();
});

describe('multipart limit HTTP boundary', () => {
  const oversized = Buffer.alloc(64, 0x61);

  it('maps oversized media upload multipart limit to 400 MEDIA_TOO_LARGE', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/media-assets')
      .query({ purpose: 'DIAGNOSIS_PHOTO' })
      .attach('file', oversized, {
        filename: 'large.png',
        contentType: 'image/png',
      });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      statusCode: 400,
      code: 'MEDIA_TOO_LARGE',
    });
    expect(media.upload).not.toHaveBeenCalled();
  });

  it('maps oversized speech upload multipart limit to 400 MEDIA_TOO_LARGE', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/speech/asr/upload')
      .attach('file', oversized, {
        filename: 'large.webm',
        contentType: 'audio/webm',
      });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      statusCode: 400,
      code: 'MEDIA_TOO_LARGE',
    });
    expect(speech.transcribeUpload).not.toHaveBeenCalled();
  });
});
