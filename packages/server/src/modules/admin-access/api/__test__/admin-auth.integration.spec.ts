import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type { AdminUser, PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_CSRF_COOKIE_NAME,
  ADMIN_REFRESH_COOKIE_NAME,
} from '../../../../shared/auth/auth-cookies.js';
import { CLOCK } from '../../../../shared/clock/clock.js';
import { configureApp } from '../../../../shared/config/configure-app.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import {
  openTestPrisma,
  TEST_DATABASE_URL,
} from '../../../billing/application/__test__/billing-test-support.js';
import { AdminAuthService } from '../../application/admin-auth.service.js';
import {
  clientAddressOf,
  LoginRateLimitService,
  normalizeClientAddress,
} from '../../application/login-rate-limit.service.js';
import { AdminAuthController } from '../admin-auth.controller.js';

const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
const SECRET = 'admin-test-secret';
const PASSWORD = 'StrongPassword123';

function setCookiesOf(response: {
  headers: Record<string, unknown>;
}): string[] {
  const raw = response.headers['set-cookie'];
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

function cookieHeader(tokens: { refresh: string; csrf: string }): string {
  return `${ADMIN_REFRESH_COOKIE_NAME}=${tokens.refresh}; ${ADMIN_CSRF_COOKIE_NAME}=${tokens.csrf}`;
}

function jsonOf<T>(response: { json(): unknown }): T {
  return response.json() as T;
}

function tokenPair(response: { headers: Record<string, unknown> }): {
  refresh: string;
  csrf: string;
} {
  const cookies = setCookiesOf(response);
  const refresh = cookieValue(cookies, ADMIN_REFRESH_COOKIE_NAME);
  const csrf = cookieValue(cookies, ADMIN_CSRF_COOKIE_NAME);
  if (!refresh || !csrf) {
    throw new Error(`missing admin cookies: ${cookies.join(' | ')}`);
  }
  return { refresh, csrf };
}

describeDb('admin auth HTTP integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let app: NestFastifyApplication;
  let jwt: JwtService;
  let now = new Date('2026-12-24T03:00:00.000Z');
  let admin: AdminUser;

  beforeEach(async () => {
    ({ raw, prisma } = await openTestPrisma());
    now = new Date('2026-12-24T03:00:00.000Z');
    jwt = new JwtService({
      secret: SECRET,
      signOptions: { expiresIn: 900 },
    });
    const config = {
      get: (key: string) => {
        if (key === 'JWT_ACCESS_SECRET') return SECRET;
        if (key === 'JWT_ACCESS_TTL_SECONDS') return 900;
        if (key === 'COOKIE_SECURE') return false;
        if (key === 'COOKIE_DOMAIN') return '.nomo.vn';
        return undefined;
      },
    } as unknown as ConfigService;
    const moduleRef = await Test.createTestingModule({
      controllers: [AdminAuthController],
      providers: [
        AdminAuthService,
        LoginRateLimitService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: config },
        { provide: CLOCK, useValue: { now: () => now } },
        Reflector,
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    admin = await prisma.adminUser.create({
      data: {
        email: `admin-${randomUUID().slice(0, 8)}@nomogreen.test`,
        passwordHash: bcrypt.hashSync(PASSWORD, 4),
        displayName: 'Quản trị kiểm thử',
        role: 'ADMIN',
        isActive: true,
      },
    });
  });

  afterEach(async () => {
    await app.close();
    await prisma.adminSession.deleteMany({ where: { adminUserId: admin.id } });
    await prisma.adminUser.deleteMany({ where: { id: admin.id } });
    await raw.$disconnect();
  });

  async function login(
    email = admin.email,
    password = PASSWORD,
    ip = '203.0.113.10',
  ) {
    return app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { 'cf-connecting-ip': ip },
      payload: { email, password },
    });
  }

  it('sets admin-only cookies without Domain and returns no refresh token', async () => {
    const response = await login();
    expect(response.statusCode).toBe(200);
    const body = jsonOf<{
      accessToken: string;
      csrfToken: string;
      admin: { id: string; role: string };
      refreshToken?: string;
    }>(response);
    expect(body.refreshToken).toBeUndefined();
    expect(body.admin).toMatchObject({ id: admin.id, role: 'ADMIN' });
    expect(body.csrfToken).toHaveLength(64);

    const cookies = setCookiesOf(response);
    const refreshCookie = cookies.find((cookie) =>
      cookie.startsWith(`${ADMIN_REFRESH_COOKIE_NAME}=`),
    );
    const csrfCookie = cookies.find((cookie) =>
      cookie.startsWith(`${ADMIN_CSRF_COOKIE_NAME}=`),
    );
    expect(refreshCookie).toContain('HttpOnly');
    expect(refreshCookie).toContain('SameSite=Lax');
    expect(refreshCookie).toContain('Path=/api/v1/admin/auth');
    expect(refreshCookie).toContain('Max-Age=604800');
    expect(refreshCookie).not.toContain('Domain=');
    expect(csrfCookie).toContain('Path=/');
    expect(csrfCookie).not.toContain('HttpOnly');
    expect(csrfCookie).not.toContain('Domain=');
    expect(cookieValue(cookies, ADMIN_CSRF_COOKIE_NAME)).toBe(body.csrfToken);

    const payload = await jwt.verifyAsync<{
      sub: string;
      sessionId: string;
      typ: string;
    }>(body.accessToken);
    expect(payload).toMatchObject({ sub: admin.id, typ: 'admin' });
    expect(payload.sessionId).toBeTruthy();

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/me',
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      admin: { id: admin.id, role: 'ADMIN' },
    });
  });

  it('returns the same error for unknown, wrong, and inactive credentials', async () => {
    const unknown = await login(
      'missing@nomogreen.test',
      PASSWORD,
      '203.0.113.11',
    );
    const wrong = await login(admin.email, 'WrongPassword123', '203.0.113.12');
    const inactive = await prisma.adminUser.create({
      data: {
        email: `inactive-${randomUUID().slice(0, 8)}@nomogreen.test`,
        passwordHash: bcrypt.hashSync(PASSWORD, 4),
        displayName: 'Bị khoá',
        role: 'ADMIN',
        isActive: false,
      },
    });
    try {
      const blocked = await login(inactive.email, PASSWORD, '203.0.113.13');
      for (const response of [unknown, wrong, blocked]) {
        expect(response.statusCode).toBe(401);
        expect(response.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
      }
    } finally {
      await prisma.adminSession.deleteMany({
        where: { adminUserId: inactive.id },
      });
      await prisma.adminUser.deleteMany({ where: { id: inactive.id } });
    }
  });

  it('rate limits the 11th attempt from one address', async () => {
    for (let index = 0; index < 10; index += 1) {
      const response = await login(
        admin.email,
        'WrongPassword123',
        '198.51.100.7',
      );
      expect(response.statusCode).toBe(401);
    }
    const limited = await login(admin.email, PASSWORD, '198.51.100.7');
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ code: 'LOGIN_RATE_LIMITED' });
    const otherAddress = await login(admin.email, PASSWORD, '198.51.100.8');
    expect(otherAddress.statusCode).toBe(200);
  });

  it('requires CSRF, rotates refresh tokens, allows a 10s replay window, then revokes', async () => {
    const loginResponse = await login();
    const loginBody = jsonOf<{ csrfToken: string; accessToken: string }>(
      loginResponse,
    );
    const first = tokenPair(loginResponse);

    const missingCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/refresh',
      headers: { cookie: cookieHeader(first) },
    });
    expect(missingCsrf.statusCode).toBe(403);
    expect(missingCsrf.json()).toMatchObject({ code: 'CSRF_TOKEN_MISSING' });

    const badCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/refresh',
      headers: {
        cookie: cookieHeader(first),
        'x-csrf-token': 'wrong',
      },
    });
    expect(badCsrf.statusCode).toBe(403);
    expect(badCsrf.json()).toMatchObject({ code: 'CSRF_TOKEN_INVALID' });

    const rotated = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/refresh',
      headers: {
        cookie: cookieHeader(first),
        'x-csrf-token': first.csrf,
      },
    });
    expect(rotated.statusCode).toBe(200);
    const rotatedBody = jsonOf<{ csrfToken: string; accessToken: string }>(
      rotated,
    );
    const second = tokenPair(rotated);
    expect(second.refresh).not.toBe(first.refresh);
    expect(second.csrf).not.toBe(loginBody.csrfToken);
    expect(rotatedBody.csrfToken).toBe(second.csrf);
    await expect(
      jwt.verifyAsync(rotatedBody.accessToken),
    ).resolves.toMatchObject({ sub: admin.id, typ: 'admin' });

    now = new Date(now.getTime() + 5_000);
    const windowReplay = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/refresh',
      headers: {
        cookie: cookieHeader(first),
        'x-csrf-token': first.csrf,
      },
    });
    expect(windowReplay.statusCode).toBe(200);
    expect(setCookiesOf(windowReplay)).toEqual([]);
    expect(windowReplay.json()).toMatchObject({ csrfToken: first.csrf });

    now = new Date(now.getTime() + 15_000);
    const lateReplay = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/refresh',
      headers: {
        cookie: cookieHeader(first),
        'x-csrf-token': first.csrf,
      },
    });
    expect(lateReplay.statusCode).toBe(401);
    const revoked = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/refresh',
      headers: {
        cookie: cookieHeader(second),
        'x-csrf-token': second.csrf,
      },
    });
    expect(revoked.statusCode).toBe(401);
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/me',
      headers: { authorization: `Bearer ${rotatedBody.accessToken}` },
    });
    expect(me.statusCode).toBe(401);
  });

  it('clears cookies and revokes the session on logout', async () => {
    const loginResponse = await login();
    const tokens = tokenPair(loginResponse);
    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/logout',
      headers: {
        cookie: cookieHeader(tokens),
        'x-csrf-token': tokens.csrf,
      },
    });
    expect(logout.statusCode).toBe(204);
    const cookies = setCookiesOf(logout);
    expect(
      cookies.find((cookie) =>
        cookie.startsWith(`${ADMIN_REFRESH_COOKIE_NAME}=`),
      ),
    ).toContain('Max-Age=0');
    expect(cookies.every((cookie) => !cookie.includes('Domain='))).toBe(true);

    const refresh = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/refresh',
      headers: {
        cookie: cookieHeader(tokens),
        'x-csrf-token': tokens.csrf,
      },
    });
    expect(refresh.statusCode).toBe(401);
  });

  it('rejects household tokens, inactive admins, revoked sessions and expired tokens', async () => {
    const loginResponse = await login();
    const body = jsonOf<{ accessToken: string }>(loginResponse);
    const payload = await jwt.verifyAsync<{ sessionId: string }>(
      body.accessToken,
    );

    const householdToken = await jwt.signAsync({
      sub: 'acc-1',
      householdId: 'hh-1',
      role: 'ADMIN',
      sessionId: 'sess-1',
      typ: 'user',
    });
    const household = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/me',
      headers: { authorization: `Bearer ${householdToken}` },
    });
    expect(household.statusCode).toBe(401);

    const expired = await jwt.signAsync(
      { sub: admin.id, sessionId: payload.sessionId, typ: 'admin' },
      { expiresIn: -10 },
    );
    const expiredResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/me',
      headers: { authorization: `Bearer ${expired}` },
    });
    expect(expiredResponse.statusCode).toBe(401);

    await prisma.adminSession.update({
      where: { id: payload.sessionId },
      data: { revokedAt: now },
    });
    const revokedResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/me',
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(revokedResponse.statusCode).toBe(401);

    await prisma.adminSession.update({
      where: { id: payload.sessionId },
      data: { revokedAt: null },
    });
    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { isActive: false },
    });
    const inactiveResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/me',
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(inactiveResponse.statusCode).toBe(401);
  });

  it('lets an EDITOR read /me so the admin shell can show its notice', async () => {
    const editor = await prisma.adminUser.create({
      data: {
        email: `editor-${randomUUID().slice(0, 8)}@nomogreen.test`,
        passwordHash: bcrypt.hashSync(PASSWORD, 4),
        displayName: 'Biên tập kiểm thử',
        role: 'EDITOR',
        isActive: true,
      },
    });
    try {
      const response = await login(editor.email, PASSWORD, '203.0.113.20');
      expect(response.statusCode).toBe(200);
      const token = jsonOf<{ accessToken: string }>(response).accessToken;
      const me = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/auth/me',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({
        admin: { id: editor.id, role: 'EDITOR' },
      });
    } finally {
      await prisma.adminSession.deleteMany({
        where: { adminUserId: editor.id },
      });
      await prisma.adminUser.deleteMany({ where: { id: editor.id } });
    }
  });
});

describe('admin login rate-limit address helpers', () => {
  it('prefers cf-connecting-ip and collapses IPv6 to /64', () => {
    expect(
      clientAddressOf({
        headers: { 'cf-connecting-ip': '2001:db8:abcd:12::99' },
        ip: '127.0.0.1',
      }),
    ).toBe('2001:db8:abcd:12::/64');
    expect(normalizeClientAddress('::ffff:192.0.2.44')).toBe('192.0.2.44');
  });

  it('enforces per-address and global limits before calling bcrypt', () => {
    let current = new Date('2026-12-24T03:00:00.000Z');
    const limiter = new LoginRateLimitService({ now: () => current });
    for (let index = 0; index < 10; index += 1) {
      limiter.assertAllowed('203.0.113.1');
    }
    expect(() => limiter.assertAllowed('203.0.113.1')).toThrow();
    for (let index = 0; index < 50; index += 1) {
      limiter.assertAllowed(`203.0.114.${index}`);
    }
    expect(() => limiter.assertAllowed('203.0.115.1')).toThrow();
    current = new Date(current.getTime() + 61_000);
    expect(() => limiter.assertAllowed('203.0.115.1')).not.toThrow();
  });
});
