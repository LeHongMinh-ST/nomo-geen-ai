import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { DomainError } from './domain-error.js';

interface RequestLike {
  method: string;
  url: string;
}

interface ResponseLike {
  status(code: number): ResponseLike;
  json?(body: unknown): unknown;
  send?(body: unknown): unknown;
}

interface ErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  code?: string;
  details?: unknown;
  path: string;
  timestamp: string;
}

function messageOf(exception: HttpException): string | string[] {
  const response = exception.getResponse();
  if (
    typeof response === 'object' &&
    response !== null &&
    'message' in response
  ) {
    const message = response.message;
    if (typeof message === 'string') return message;
    if (
      Array.isArray(message) &&
      message.every((item) => typeof item === 'string')
    ) {
      return message;
    }
  }
  return exception.message;
}

function codeOf(exception: HttpException): string | undefined {
  const response = exception.getResponse();
  if (typeof response !== 'object' || response === null) return undefined;
  if (!('code' in response) || typeof response.code !== 'string') {
    return undefined;
  }
  return response.code;
}

function detailsOf(exception: HttpException): unknown {
  const response = exception.getResponse();
  if (
    typeof response !== 'object' ||
    response === null ||
    !('details' in response)
  ) {
    return undefined;
  }
  return response.details;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<ResponseLike>();
    const request = context.getRequest<RequestLike>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let code: string | undefined;
    let details: unknown;

    if (exception instanceof DomainError) {
      status = exception.httpStatus;
      message = exception.message;
      code = exception.code;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      message = messageOf(exception);
      code = codeOf(exception);
      details = detailsOf(exception);
    } else {
      this.logger.error(
        `${request.method} ${request.url} — unhandled exception`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ErrorBody = {
      statusCode: status,
      error: HttpStatus[status] ?? 'Error',
      message,
      ...(code ? { code } : {}),
      ...(details !== undefined ? { details } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    };

    const statusResponse = response.status(status);
    if (typeof statusResponse.json === 'function') {
      statusResponse.json(body);
    } else if (typeof statusResponse.send === 'function') {
      statusResponse.send(body);
    }
  }
}
