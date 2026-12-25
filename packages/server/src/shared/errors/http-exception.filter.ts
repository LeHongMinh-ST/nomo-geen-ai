import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { DomainError } from './domain-error.js';

const logger = new Logger('HttpExceptionFilter');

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

/** Framework errors ("Cannot GET /x", "Unauthorized") are in English. */
function isVietnamese(message: string | string[]): boolean {
  return /[À-ỹ]/.test(String(message));
}

function statusMessage(status: number): string {
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Bạn đăng nhập lại.';
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (status === 404) return 'Không tìm thấy dữ liệu yêu cầu.';
  if (status === 413) return 'Tệp gửi lên quá lớn.';
  if (status === 415) return 'Định dạng gửi lên không được hỗ trợ.';
  if (status === 429) return 'Bạn thao tác quá nhanh. Bạn thử lại sau nhé.';
  if (status >= 500) return 'Máy chủ đang gặp sự cố. Bạn thử lại sau nhé.';
  return 'Yêu cầu không hợp lệ.';
}

/** AI errors written for the user; the others name the provider and model. */
const PLAIN_AI_ERRORS = new Set(['AI_DAILY_LIMIT', 'AI_TTS_EMPTY']);
const AI_ERROR_MESSAGE =
  'Trợ lý đang bận hoặc gặp trục trặc. Bạn thử lại sau ít phút nhé.';

/** The error envelope every endpoint returns; unexpected faults stay vague. */
export function toErrorBody(
  exception: unknown,
  path: string,
  method = 'POST',
): ErrorBody {
  let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
  let message: string | string[] = '';
  let code: string | undefined;
  let details: unknown;
  if (exception instanceof DomainError) {
    status = exception.httpStatus;
    code = exception.code;
    if (code.startsWith('AI_') && !PLAIN_AI_ERRORS.has(code)) {
      logger.warn(`${method} ${path} — ${code}: ${exception.message}`);
      message = AI_ERROR_MESSAGE;
    } else {
      message = exception.message;
      details = exception.details;
    }
  } else if (exception instanceof HttpException) {
    status = exception.getStatus();
    message = messageOf(exception);
    code = codeOf(exception);
    details = detailsOf(exception);
  } else {
    logger.error(
      `${method} ${path} — unhandled exception`,
      exception instanceof Error ? exception.stack : String(exception),
    );
  }
  return {
    statusCode: status,
    error: HttpStatus[status] ?? 'Error',
    message: isVietnamese(message) ? message : statusMessage(status),
    ...(code ? { code } : {}),
    ...(details !== undefined ? { details } : {}),
    path,
    timestamp: new Date().toISOString(),
  };
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<ResponseLike>();
    const request = context.getRequest<RequestLike>();
    // Search queries can carry phone numbers or emails; never log them.
    const path = request.url.split('?')[0] ?? '/';
    const body = toErrorBody(exception, path, request.method);
    const statusResponse = response.status(body.statusCode);
    if (typeof statusResponse.json === 'function') {
      statusResponse.json(body);
    } else if (typeof statusResponse.send === 'function') {
      statusResponse.send(body);
    }
  }
}
