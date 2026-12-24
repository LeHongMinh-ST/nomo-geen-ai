import { randomBytes, timingSafeEqual } from 'node:crypto';
import { forbidden, unauthorized } from '../errors/domain-error.js';

export const REFRESH_COOKIE_NAME = 'ng_refresh_token';
export const CSRF_COOKIE_NAME = 'ng_csrf_token';
export const ADMIN_REFRESH_COOKIE_NAME = 'ng_admin_refresh';
export const ADMIN_CSRF_COOKIE_NAME = 'ng_admin_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
export const ADMIN_REFRESH_COOKIE_PATH = '/api/v1/admin/auth';
export const CSRF_COOKIE_PATH = '/';

export interface CookieNames {
  refreshCookieName: string;
  refreshCookiePath: string;
  csrfCookieName: string;
  csrfCookiePath: string;
}

export const HOUSEHOLD_COOKIE_NAMES: CookieNames = {
  refreshCookieName: REFRESH_COOKIE_NAME,
  refreshCookiePath: REFRESH_COOKIE_PATH,
  csrfCookieName: CSRF_COOKIE_NAME,
  csrfCookiePath: CSRF_COOKIE_PATH,
};

export const ADMIN_COOKIE_NAMES: CookieNames = {
  refreshCookieName: ADMIN_REFRESH_COOKIE_NAME,
  refreshCookiePath: ADMIN_REFRESH_COOKIE_PATH,
  csrfCookieName: ADMIN_CSRF_COOKIE_NAME,
  csrfCookiePath: CSRF_COOKIE_PATH,
};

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

function domainFor(names: CookieNames, domain?: string): string | undefined {
  // Admin cookies must never leak to sibling apps on the parent domain.
  return names.refreshCookieName === ADMIN_REFRESH_COOKIE_NAME
    ? undefined
    : domain;
}

export function buildAuthCookies(
  refreshToken: string,
  csrfToken: string,
  options: AuthCookieOptions,
  names: CookieNames = HOUSEHOLD_COOKIE_NAMES,
): string[] {
  const domain = domainFor(names, options.domain);
  return [
    serializeCookie(names.refreshCookieName, refreshToken, {
      httpOnly: true,
      path: names.refreshCookiePath,
      maxAgeSeconds: options.maxAgeSeconds,
      secure: options.secure,
      ...(domain ? { domain } : {}),
    }),
    serializeCookie(names.csrfCookieName, csrfToken, {
      path: names.csrfCookiePath,
      maxAgeSeconds: options.maxAgeSeconds,
      secure: options.secure,
      ...(domain ? { domain } : {}),
    }),
  ];
}

export function buildClearAuthCookies(
  secure: boolean,
  domain?: string,
  names: CookieNames = HOUSEHOLD_COOKIE_NAMES,
): string[] {
  const effectiveDomain = domainFor(names, domain);
  return [
    serializeCookie(names.refreshCookieName, '', {
      httpOnly: true,
      path: names.refreshCookiePath,
      maxAgeSeconds: 0,
      secure,
      ...(effectiveDomain ? { domain: effectiveDomain } : {}),
    }),
    serializeCookie(names.csrfCookieName, '', {
      path: names.csrfCookiePath,
      maxAgeSeconds: 0,
      secure,
      ...(effectiveDomain ? { domain: effectiveDomain } : {}),
    }),
  ];
}

export function readRefreshToken(
  request: CookieRequestLike,
  names: CookieNames = HOUSEHOLD_COOKIE_NAMES,
): string | null {
  return parseCookies(request.headers.cookie)[names.refreshCookieName] || null;
}

export function readCsrfToken(
  request: CookieRequestLike,
  names: CookieNames = HOUSEHOLD_COOKIE_NAMES,
): string | null {
  return parseCookies(request.headers.cookie)[names.csrfCookieName] || null;
}

/** Double-submit cookie check: header must match the readable CSRF cookie. */
export function assertCsrf(
  request: CookieRequestLike,
  names: CookieNames = HOUSEHOLD_COOKIE_NAMES,
): void {
  const cookies = parseCookies(request.headers.cookie);
  const cookieToken = cookies[names.csrfCookieName];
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

export function requireRefreshToken(
  request: CookieRequestLike,
  names: CookieNames = HOUSEHOLD_COOKIE_NAMES,
): string {
  const refreshToken = readRefreshToken(request, names);
  if (!refreshToken) {
    throw unauthorized(
      'INVALID_REFRESH_TOKEN',
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    );
  }
  return refreshToken;
}
