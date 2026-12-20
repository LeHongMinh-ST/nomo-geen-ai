import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { Clock } from '../../../../shared/clock/clock.js';
import { sha256Hex } from '../../../../shared/text/text.util.js';
import type { AccessRepository } from '../../domain/household.js';
import { TokenService } from '../token.service.js';

const FIXED_NOW = new Date('2026-12-20T00:00:00.000Z');

describe('TokenService', () => {
  function setup() {
    const clock: Clock = { now: () => FIXED_NOW };
    const repo = {
      findSessionByTokenHash: vi.fn(),
      findAccountById: vi.fn(),
      findHouseholdByOwnerAccountId: vi.fn(),
      rotateSession: vi.fn().mockResolvedValue(true),
      revokeSession: vi.fn(),
    };
    const jwt = { signAsync: vi.fn().mockResolvedValue('access-jwt') };
    const config = {
      get: (key: string) => {
        if (key === 'REFRESH_TTL_DAYS') return 30;
        if (key === 'JWT_ACCESS_TTL_SECONDS') return 900;
        return undefined;
      },
    };
    const service = new TokenService(
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
      repo as unknown as AccessRepository,
      clock,
    );
    return { repo, jwt, service };
  }

  it('rotates the refresh token hash and expiry on refresh', async () => {
    const { repo, service } = setup();
    const oldToken = 'old-refresh-token';
    repo.findSessionByTokenHash.mockResolvedValue({
      id: 'sess-1',
      accountId: 'acc-1',
      revokedAt: null,
      expiresAt: new Date(FIXED_NOW.getTime() + 60_000),
    });
    repo.findAccountById.mockResolvedValue({
      id: 'acc-1',
      role: 'USER',
      status: 'ACTIVE',
    });
    repo.findHouseholdByOwnerAccountId.mockResolvedValue({ id: 'hh-1' });

    const result = await service.refresh(oldToken);

    expect(result.accessToken).toBe('access-jwt');
    expect(result.refreshToken).not.toBe(oldToken);
    expect(result.refreshToken).toHaveLength(64);
    expect(repo.findSessionByTokenHash).toHaveBeenCalledWith(
      sha256Hex(oldToken),
    );
    expect(repo.rotateSession).toHaveBeenCalledTimes(1);
    const [sessionId, expectedHash, newHash, expiresAt] =
      repo.rotateSession.mock.calls[0];
    expect(sessionId).toBe('sess-1');
    expect(expectedHash).toBe(sha256Hex(oldToken));
    expect(newHash).toBe(sha256Hex(result.refreshToken));
    expect(newHash).not.toBe(expectedHash);
    expect((expiresAt as Date).getTime()).toBeGreaterThan(FIXED_NOW.getTime());
  });

  it('allows only one concurrent refresh for the same old token via CAS', async () => {
    const { repo, service } = setup();
    const oldToken = 'old-refresh-token';
    const oldHash = sha256Hex(oldToken);
    let storedHash = oldHash;
    const session = {
      id: 'sess-1',
      accountId: 'acc-1',
      revokedAt: null,
      expiresAt: new Date(FIXED_NOW.getTime() + 60_000),
    };
    repo.findSessionByTokenHash.mockImplementation(async (hash: string) =>
      hash === storedHash ? session : null,
    );
    repo.findAccountById.mockResolvedValue({
      id: 'acc-1',
      role: 'USER',
      status: 'ACTIVE',
    });
    repo.findHouseholdByOwnerAccountId.mockResolvedValue({ id: 'hh-1' });
    repo.rotateSession.mockImplementation(
      async (
        _sessionId: string,
        expectedHash: string,
        newHash: string,
      ): Promise<boolean> => {
        await Promise.resolve();
        if (expectedHash !== storedHash) return false;
        storedHash = newHash;
        return true;
      },
    );

    const results = await Promise.allSettled([
      service.refresh(oldToken),
      service.refresh(oldToken),
    ]);

    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({
      code: 'INVALID_REFRESH_TOKEN',
      httpStatus: 401,
    });
    expect(storedHash).not.toBe(oldHash);
  });

  it('revokes the session matching the refresh cookie token', async () => {
    const { repo, service } = setup();
    repo.findSessionByTokenHash.mockResolvedValue({
      id: 'sess-1',
      revokedAt: null,
    });

    await service.revokeByRefreshToken('refresh-1');

    expect(repo.findSessionByTokenHash).toHaveBeenCalledWith(
      sha256Hex('refresh-1'),
    );
    expect(repo.revokeSession).toHaveBeenCalledWith('sess-1');
  });
});
