import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpExceptionFilter } from '../errors/http-exception.filter.js';
import { validationExceptionFactory } from '../utils/validation-error.util.js';

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1', {
    exclude: ['health', 'health/ready'],
  });
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('NomoGreen AI API')
    .setDescription('REST API modular monolith cho MVP-1 NomoGreen AI')
    .setVersion('1.0')
    .addBearerAuth()
    .addCookieAuth(
      'ng_refresh_token',
      { type: 'apiKey', in: 'cookie', name: 'ng_refresh_token' },
      'refreshCookie',
    )
    .build();
  SwaggerModule.setup(
    'api/docs',
    app,
    SwaggerModule.createDocument(app, config),
  );
}
