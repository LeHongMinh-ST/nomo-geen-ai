import { ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import {
  buildAuthCookies,
  CSRF_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from '../../../../shared/auth/auth-cookies.js';
import { configureApp } from '../../../../shared/config/configure-app.js';
import { AuthService } from '../../application/auth.service.js';
import { AuthController } from '../auth.controller.js';

const account = {
  accountId: 'acc-1',
  loginIdentifier: '0912345678',
  role: 'FARMER' as const,
  status: 'ACTIVE' as const,
};

const household = {
  householdId: 'hh-1',
  displayName: 'Nguyễn Thị Lan',
  provinceCode: '01',
  communeCode: '00004',
  textScale: 'normal',
  voiceEnabled: true,
  notifyWeather: true,
  notifyDiagnosis: true,
  notifyCapture: true,
};

function tokens(accessToken: string, refreshToken: string) {
  return {
    accessToken,
    refreshToken,
    tokenType: 'Bearer' as const,
    expiresIn: 900,
  };
}

function setCookiesOf(headers: Record<string, unknown>): string[] {
  const raw = headers['set-cookie'];
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') return [raw];
  return [];
}

function cookieValue(cookies: string[], name: string): string | undefined {
  const prefix = `${name}=`;
  return cookies
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length)
    .split(';')[0];
}

describe('AuthController cookies + CSRF', () => {
  let app: NestFastifyApplication;
  let auth: {
    register: Mock;
    login: Mock;
    refresh: Mock;
    logoutByRefreshToken: Mock;
  };

  async function createApp(cookieSecure = true, cookieDomain?: string) {
    auth = {
      register: vi.fn(),
      login: vi.fn(),
      refresh: vi.fn(),
      logoutByRefreshToken: vi.fn(),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: auth },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => {
              if (key === 'REFRESH_TTL_DAYS') return 30;
              if (key === 'COOKIE_SECURE') return cookieSecure;
              if (key === 'COOKIE_DOMAIN') return cookieDomain;
              return undefined;
            },
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  }

  beforeEach(async () => {
    await createApp(true);
  });

  afterEach(async () => {
    await app.close();
  });

  it('login sets HttpOnly refresh + readable CSRF cookies and hides refreshToken in JSON', async () => {
    auth.login.mockResolvedValue({
      ...tokens('access-1', 'refresh-1'),
      account,
      household,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { loginIdentifier: '0912345678', password: 'MatKhau123' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.accessToken).toBe('access-1');
    expect(body.refreshToken).toBeUndefined();
    expect(body.account).toEqual(account);

    const cookies = setCookiesOf(response.headers);
    const refreshCookie = cookies.find((cookie) =>
      cookie.startsWith(`${REFRESH_COOKIE_NAME}=refresh-1`),
    );
    expect(refreshCookie).toContain('HttpOnly');
    expect(refreshCookie).toContain('Secure');
    expect(refreshCookie).toContain('SameSite=Lax');
    expect(refreshCookie).toContain('Path=/api/v1/auth');
    expect(refreshCookie).toContain('Max-Age=2592000');

    const csrfCookie = cookies.find((cookie) =>
      cookie.startsWith(`${CSRF_COOKIE_NAME}=`),
    );
    expect(csrfCookie).toBeTruthy();
    expect(csrfCookie).not.toContain('HttpOnly');
    expect(csrfCookie).toContain('SameSite=Lax');
    expect(csrfCookie).toContain('Path=/');
    const csrfValue = cookieValue(cookies, CSRF_COOKIE_NAME);
    expect(csrfValue?.length).toBe(64);
    expect(body.csrfToken).toBe(csrfValue);
  });

  it('exposes the current CSRF cookie token for cross-subdomain clients', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/csrf',
      headers: { cookie: `${CSRF_COOKIE_NAME}=csrf-1` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ csrfToken: 'csrf-1' });

    const missing = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/csrf',
    });
    expect(missing.statusCode).toBe(200);
    expect(missing.json()).toEqual({ csrfToken: null });
  });

  it('share cookies across subdomains when COOKIE_DOMAIN is configured', async () => {
    await app.close();
    await createApp(true, '.nomo.vn');
    auth.login.mockResolvedValue({
      ...tokens('access-1', 'refresh-1'),
      account,
      household,
    });

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { loginIdentifier: '0912345678', password: 'MatKhau123' },
    });
    const cookies = setCookiesOf(login.headers);
    expect(cookies).toHaveLength(2);
    expect(cookies.every((cookie) => cookie.includes('Domain=.nomo.vn'))).toBe(
      true,
    );

    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: {
        cookie: `${REFRESH_COOKIE_NAME}=refresh-1; ${CSRF_COOKIE_NAME}=csrf-1`,
        'x-csrf-token': 'csrf-1',
      },
    });
    expect(logout.statusCode).toBe(204);
    const cleared = setCookiesOf(logout.headers);
    expect(cleared.every((cookie) => cookie.includes('Domain=.nomo.vn'))).toBe(
      true,
    );
  });

  it('omits Secure when COOKIE_SECURE=false for local http', async () => {
    await app.close();
    await createApp(false);
    auth.login.mockResolvedValue({
      ...tokens('access-1', 'refresh-1'),
      account,
      household,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { loginIdentifier: '0912345678', password: 'MatKhau123' },
    });

    const cookies = setCookiesOf(response.headers);
    expect(cookies.some((cookie) => cookie.includes('Secure'))).toBe(false);
    expect(cookies.some((cookie) => cookie.includes('HttpOnly'))).toBe(true);
  });

  it('refresh rejects missing or mismatched CSRF with 403 codes', async () => {
    const cookie = `${REFRESH_COOKIE_NAME}=refresh-1; ${CSRF_COOKIE_NAME}=csrf-1`;

    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(403);
    expect(missing.json().code).toBe('CSRF_TOKEN_MISSING');

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { cookie, 'x-csrf-token': 'csrf-wrong' },
    });
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json().code).toBe('CSRF_TOKEN_INVALID');
    expect(auth.refresh).not.toHaveBeenCalled();
  });

  it('refresh accepts the empty chunked body a tunnel sends, but no unknown content', async () => {
    auth.refresh.mockResolvedValue(tokens('access-2', 'refresh-2'));
    const headers = {
      cookie: `${REFRESH_COOKIE_NAME}=refresh-1; ${CSRF_COOKIE_NAME}=csrf-1`,
      'x-csrf-token': 'csrf-1',
      'transfer-encoding': 'chunked',
    };

    const empty = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers,
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json().accessToken).toBe('access-2');

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { ...headers, 'content-type': 'application/xml' },
      payload: '<a/>',
    });
    expect(unknown.statusCode).toBe(415);
    expect(auth.refresh).toHaveBeenCalledTimes(1);
  });

  it('refresh reads cookie, rotates tokens/cookies and returns only public tokens', async () => {
    auth.refresh.mockResolvedValue(tokens('access-2', 'refresh-2'));

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: {
        cookie: `${REFRESH_COOKIE_NAME}=refresh-1; ${CSRF_COOKIE_NAME}=csrf-1`,
        'x-csrf-token': 'csrf-1',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(auth.refresh).toHaveBeenCalledWith('refresh-1');
    const body = response.json();
    expect(body).toMatchObject({
      accessToken: 'access-2',
      tokenType: 'Bearer',
      expiresIn: 900,
    });
    const cookies = setCookiesOf(response.headers);
    expect(cookieValue(cookies, REFRESH_COOKIE_NAME)).toBe('refresh-2');
    const csrfToken = cookieValue(cookies, CSRF_COOKIE_NAME);
    expect(csrfToken).not.toBe('csrf-1');
    expect(csrfToken?.length).toBe(64);
    expect(body.csrfToken).toBe(csrfToken);
  });

  it('refresh without refresh cookie returns 401 INVALID_REFRESH_TOKEN', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: {
        cookie: `${CSRF_COOKIE_NAME}=csrf-1`,
        'x-csrf-token': 'csrf-1',
      },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('INVALID_REFRESH_TOKEN');
    expect(auth.refresh).not.toHaveBeenCalled();
  });

  it('logout requires CSRF, revokes session and clears both cookies', async () => {
    const cookie = `${REFRESH_COOKIE_NAME}=refresh-1; ${CSRF_COOKIE_NAME}=csrf-1`;
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(403);
    expect(missing.json().code).toBe('CSRF_TOKEN_MISSING');
    expect(auth.logoutByRefreshToken).not.toHaveBeenCalled();

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie, 'x-csrf-token': 'csrf-1' },
    });
    expect(response.statusCode).toBe(204);
    expect(auth.logoutByRefreshToken).toHaveBeenCalledWith('refresh-1');
    const cookies = setCookiesOf(response.headers);
    const refreshCookie = cookies.find((item) =>
      item.startsWith(`${REFRESH_COOKIE_NAME}=`),
    );
    const csrfCookie = cookies.find((item) =>
      item.startsWith(`${CSRF_COOKIE_NAME}=`),
    );
    expect(refreshCookie).toContain('Max-Age=0');
    expect(refreshCookie).toContain('HttpOnly');
    expect(csrfCookie).toContain('Max-Age=0');
  });

  it('buildAuthCookies toggles Secure by config', () => {
    const secureCookies = buildAuthCookies('refresh', 'csrf', {
      maxAgeSeconds: 60,
      secure: true,
    });
    expect(secureCookies.every((cookie) => cookie.includes('Secure'))).toBe(
      true,
    );
    const insecureCookies = buildAuthCookies('refresh', 'csrf', {
      maxAgeSeconds: 60,
      secure: false,
    });
    expect(insecureCookies.some((cookie) => cookie.includes('Secure'))).toBe(
      false,
    );
  });
});
