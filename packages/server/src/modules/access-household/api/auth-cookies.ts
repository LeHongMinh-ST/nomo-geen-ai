import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  forbidden,
  unauthorized,
} from '../../../shared/errors/domain-error.js';

export const REFRESH_COOKIE_NAME = 'ng_refresh_token';
export const CSRF_COOKIE_NAME = 'ng_csrf_token';
export const CSRF_HEADER_NAME = 'x-csrf-token';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
export const CSRF_COOKIE_PATH = '/';

export interface CookieRequestLike {
  headers: {
    cookie?: string;
    'x-csrf-token'?: string | string[];
  };
}

export interface CookieReplyLike {
  header(name: string, value: string | string[]): unknown;
}

export interface AuthCookieOptions {
  maxAgeSeconds: number;
  secure: boolean;
  domain?: string;
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString('hex');
}

export function parseCookies(
  header: string | undefined,
): Record<string, string> {
  if (!header) return {};
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const rawValue = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

function serializeCookie(
  name: string,
  value: string,
  options: {
    httpOnly?: boolean;
    path: string;
    maxAgeSeconds: number;
    secure: boolean;
    domain?: string;
  },
): string {
  const attributes = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path}`,
    'SameSite=Lax',
    `Max-Age=${options.maxAgeSeconds}`,
  ];
  if (options.maxAgeSeconds <= 0) {
    attributes.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (options.domain) attributes.push(`Domain=${options.domain}`);
  if (options.httpOnly) attributes.push('HttpOnly');
  if (options.secure) attributes.push('Secure');
  return attributes.join('; ');
}

export function buildAuthCookies(
  refreshToken: string,
  csrfToken: string,
  options: AuthCookieOptions,
): string[] {
  return [
    serializeCookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      path: REFRESH_COOKIE_PATH,
      maxAgeSeconds: options.maxAgeSeconds,
      secure: options.secure,
      domain: options.domain,
    }),
    serializeCookie(CSRF_COOKIE_NAME, csrfToken, {
      path: CSRF_COOKIE_PATH,
      maxAgeSeconds: options.maxAgeSeconds,
      secure: options.secure,
      domain: options.domain,
    }),
  ];
}

export function buildClearAuthCookies(
  secure: boolean,
  domain?: string,
): string[] {
  return [
    serializeCookie(REFRESH_COOKIE_NAME, '', {
      httpOnly: true,
      path: REFRESH_COOKIE_PATH,
      maxAgeSeconds: 0,
      secure,
      domain,
    }),
    serializeCookie(CSRF_COOKIE_NAME, '', {
      path: CSRF_COOKIE_PATH,
      maxAgeSeconds: 0,
      secure,
      domain,
    }),
  ];
}

export function readRefreshToken(request: CookieRequestLike): string | null {
  return parseCookies(request.headers.cookie)[REFRESH_COOKIE_NAME] || null;
}

export function readCsrfToken(request: CookieRequestLike): string | null {
  return parseCookies(request.headers.cookie)[CSRF_COOKIE_NAME] || null;
}

/** Double-submit cookie check: header must match the readable CSRF cookie. */
export function assertCsrf(request: CookieRequestLike): void {
  const cookies = parseCookies(request.headers.cookie);
  const cookieToken = cookies[CSRF_COOKIE_NAME];
  const rawHeader = request.headers[CSRF_HEADER_NAME];
  const headerToken = (
    Array.isArray(rawHeader) ? rawHeader[0] : rawHeader
  )?.trim();
  if (!cookieToken || !headerToken) {
    throw forbidden('CSRF_TOKEN_MISSING', 'Thiếu mã CSRF.');
  }
  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);
  if (
    cookieBuffer.length !== headerBuffer.length ||
    !timingSafeEqual(cookieBuffer, headerBuffer)
  ) {
    throw forbidden('CSRF_TOKEN_INVALID', 'Mã CSRF không hợp lệ.');
  }
}

export function requireRefreshToken(request: CookieRequestLike): string {
  const refreshToken = readRefreshToken(request);
  if (!refreshToken) {
    throw unauthorized(
      'INVALID_REFRESH_TOKEN',
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    );
  }
  return refreshToken;
}
