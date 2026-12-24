import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from '../http-exception.filter.js';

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
      message: 'Internal server error',
      path: '/api/v1/admin/households',
    });
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).not.toContain('0912345678');
    expect(logged).not.toContain('lan@example.com');
  });
});
