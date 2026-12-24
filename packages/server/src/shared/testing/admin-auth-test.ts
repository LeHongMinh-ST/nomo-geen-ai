import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { AdminRole } from '@prisma/client';
import { vi } from 'vitest';
import { AdminAuthGuard } from '../auth/admin-auth.guard.js';
import { CLOCK } from '../clock/clock.js';
import { PrismaService } from '../database/prisma.service.js';

export interface AdminAuthTestDouble {
  state: { role: AdminRole; isActive: boolean; revoked: boolean };
  providers: Provider[];
}

const ADMIN_TOKEN = 'admin-token';
const HOUSEHOLD_TOKEN = 'household-token';

/** Providers that make a controller using AdminAuthGuard testable over HTTP. */
export function createAdminAuthTestDouble(
  initialRole: AdminRole = 'EDITOR',
): AdminAuthTestDouble {
  const state = { role: initialRole, isActive: true, revoked: false };
  const verifyAsync = vi.fn(async (token: string) => {
    if (token === ADMIN_TOKEN) {
      return { sub: 'admin-1', sessionId: 'admin-sess-1', typ: 'admin' };
    }
    if (token === HOUSEHOLD_TOKEN) {
      return {
        sub: 'acc-1',
        householdId: 'hh-1',
        role: 'ADMIN',
        sessionId: 'household-sess-1',
      };
    }
    throw new Error('invalid token');
  });
  const findUnique = vi.fn(async () => ({
    id: 'admin-sess-1',
    adminUserId: 'admin-1',
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: state.revoked ? new Date() : null,
    adminUser: {
      id: 'admin-1',
      email: 'admin@nomogreen.local',
      displayName: 'Quản trị',
      role: state.role,
      isActive: state.isActive,
    },
  }));
  return {
    state,
    providers: [
      { provide: JwtService, useValue: { verifyAsync } },
      {
        provide: ConfigService,
        useValue: {
          get: (key: string) =>
            key === 'JWT_ACCESS_SECRET' ? 'secret' : undefined,
        },
      },
      {
        provide: PrismaService,
        useValue: { adminSession: { findUnique } },
      },
      { provide: Reflector, useValue: new Reflector() },
      { provide: CLOCK, useValue: { now: () => new Date() } },
      { provide: AdminAuthGuard, useClass: AdminAuthGuard },
    ],
  };
}

export function installAdminAuthHeaders(fastify: {
  addHook(
    name: string,
    hook: (
      request: { headers: Record<string, string | undefined> },
      reply: unknown,
      done: () => void,
    ) => void,
  ): void;
}): void {
  fastify.addHook('onRequest', (request, _reply, done) => {
    request.headers.authorization ??= `Bearer ${ADMIN_TOKEN}`;
    done();
  });
}

export const ADMIN_TEST_TOKEN = ADMIN_TOKEN;
export const HOUSEHOLD_TEST_TOKEN = HOUSEHOLD_TOKEN;
