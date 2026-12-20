import {
  BadRequestException,
  type INestApplication,
  type ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpExceptionFilter } from '../errors/http-exception.filter.js';

function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): unknown[] {
  const result: unknown[] = [];
  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints) {
      result.push({
        field: path,
        constraints: Object.values(error.constraints),
      });
    }
    if (error.children?.length) {
      result.push(...flattenValidationErrors(error.children, path));
    }
  }
  return result;
}

function validationExceptionFactory(
  errors: ValidationError[],
): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_FAILED',
    message: 'Dữ liệu gửi lên không hợp lệ.',
    details: flattenValidationErrors(errors),
  });
}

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
