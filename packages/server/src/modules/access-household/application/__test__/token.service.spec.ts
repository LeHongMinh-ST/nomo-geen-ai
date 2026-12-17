import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import { sha256Hex } from '../../../../shared/utils/text.util.js';
import type { AccessRepository } from '../../domain/household.js';
import { TokenService } from '../token.service.js';

describe('TokenService', () => {
  function setup() {
    const repo = {
      findSessionByTokenHash: vi.fn(),
      findAccountById: vi.fn(),
      findHouseholdByOwnerAccountId: vi.fn(),
      rotateSession: vi.fn(),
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
      expiresAt: new Date(Date.now() + 60_000),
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
    const [sessionId, tokenHash, expiresAt] = repo.rotateSession.mock.calls[0];
    expect(sessionId).toBe('sess-1');
    expect(tokenHash).toBe(sha256Hex(result.refreshToken));
    expect(tokenHash).not.toBe(sha256Hex(oldToken));
    expect((expiresAt as Date).getTime()).toBeGreaterThan(Date.now());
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
