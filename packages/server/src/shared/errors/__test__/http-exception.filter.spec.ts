import {
  BadRequestException,
  HttpException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DomainError, serviceUnavailable } from '../domain-error.js';
import { HttpExceptionFilter, toErrorBody } from '../http-exception.filter.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('HttpExceptionFilter query redaction', () => {
  it('keeps search identifiers out of the error path and server log', () => {
    const errorLog = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    let body: unknown;
    const response = {
      status: vi.fn(() => response),
      json: vi.fn((value: unknown) => {
        body = value;
        return value;
      }),
    };
    const request = {
      method: 'GET',
      url: '/api/v1/admin/households?search=0912345678%20lan%40example.com',
    };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    };

    new HttpExceptionFilter().catch(new Error('db down'), host as never);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(body).toMatchObject({
      statusCode: 500,
      message: 'Máy chủ đang gặp sự cố. Bạn thử lại sau nhé.',
      path: '/api/v1/admin/households',
    });
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).not.toContain('0912345678');
    expect(logged).not.toContain('lan@example.com');
  });
});

describe('toErrorBody hides the AI provider', () => {
  it('replaces provider errors and keeps the original in the log', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const body = toErrorBody(
      serviceUnavailable('AI_PROVIDER_FAILED', 'DeepSeek ASR trả lỗi 500.', {
        model: 'deepseek-flash',
      }),
      '/speech/asr',
    );
    expect(body.code).toBe('AI_PROVIDER_FAILED');
    expect(JSON.stringify(body)).not.toMatch(/deepseek/i);
    expect(JSON.stringify(warn.mock.calls)).toContain('DeepSeek ASR');
  });

  it('keeps the daily limit message', () => {
    const limit = new DomainError('AI_DAILY_LIMIT', 'Hết lượt hôm nay.', 429);
    expect(toErrorBody(limit, '/').message).toBe('Hết lượt hôm nay.');
  });
});

describe('toErrorBody only answers in Vietnamese', () => {
  it.each([
    [new NotFoundException('Cannot GET /api/v1/x'), 404],
    [new UnauthorizedException(), 401],
    [new HttpException('ThrottlerException: Too Many Requests', 429), 429],
    [new BadRequestException(['name must be a string']), 400],
  ])('%s', (exception, status) => {
    const body = toErrorBody(exception, '/x');
    expect(body.statusCode).toBe(status);
    expect(body.message).toMatch(/[À-ỹ]/);
    expect(body.message).not.toMatch(/Cannot|Unauthorized|Too Many|must be/);
  });
});
