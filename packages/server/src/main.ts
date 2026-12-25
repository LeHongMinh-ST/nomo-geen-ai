import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import multipart from '@fastify/multipart';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp } from './shared/config/configure-app.js';

// Node gives each address 250 ms to connect, which a slow rural or mobile link
// misses, and the AI call then fails before it was ever sent.
setDefaultAutoSelectFamilyAttemptTimeout(1_000);

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );
  const config = app.get(ConfigService);
  const multipartLimit = Math.max(
    config.get<number>('MEDIA_MAX_IMAGE_BYTES') ?? 5_242_880,
    config.get<number>('MEDIA_MAX_AUDIO_BYTES') ?? 10_485_760,
  );
  await app.register(multipart, {
    limits: {
      fileSize: multipartLimit,
      files: 1,
    },
  });
  configureApp(app);

  const origin = config.get<string>('CORS_ORIGIN') ?? 'http://localhost:5173';
  app.enableCors({
    origin: origin
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  });
  app.enableShutdownHooks();

  const port = config.get<number>('PORT') ?? 3000;
  await app.listen(port, '0.0.0.0');
}

await bootstrap();
