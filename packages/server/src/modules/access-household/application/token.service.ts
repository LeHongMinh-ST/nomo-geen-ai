import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { unauthorized } from '../../../shared/errors/domain-error.js';
import { sha256Hex } from '../../../shared/text/text.util.js';
import {
  ACCESS_REPOSITORY,
  type AccessRepository,
  type AccountRecord,
  type HouseholdRecord,
} from '../domain/household.js';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(ACCESS_REPOSITORY) private readonly repo: AccessRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async issue(
    account: AccountRecord,
    household: HouseholdRecord,
    deviceLabel?: string,
  ): Promise<AuthTokens> {
    const refreshToken = randomBytes(32).toString('hex');
    const days = this.config.get<number>('REFRESH_TTL_DAYS') ?? 30;
    const expiresAt = new Date(
      this.clock.now().getTime() + days * 24 * 60 * 60 * 1000,
    );
    const session = await this.repo.createSession({
      accountId: account.id,
      tokenHash: sha256Hex(refreshToken),
      expiresAt,
      deviceLabel,
    });
    return {
      accessToken: await this.sign(
        account.id,
        household.id,
        account.role,
        session.id,
      ),
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.get<number>('JWT_ACCESS_TTL_SECONDS') ?? 900,
    };
  }

  async refresh(rawRefreshToken: string): Promise<AuthTokens> {
    const currentTokenHash = sha256Hex(rawRefreshToken);
    const session = await this.repo.findSessionByTokenHash(currentTokenHash);
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= this.clock.now().getTime()
    ) {
      throw unauthorized(
        'INVALID_REFRESH_TOKEN',
        'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      );
    }
    const account = await this.repo.findAccountById(session.accountId);
    if (account?.status !== 'ACTIVE') {
      throw unauthorized(
        'ACCOUNT_UNAVAILABLE',
        'Tài khoản không còn hoạt động.',
      );
    }
    const household = await this.repo.findHouseholdByOwnerAccountId(account.id);
    if (!household) {
      throw unauthorized('HOUSEHOLD_NOT_FOUND', 'Không tìm thấy hộ.');
    }
    const rotatedRefreshToken = randomBytes(32).toString('hex');
    const days = this.config.get<number>('REFRESH_TTL_DAYS') ?? 30;
    const expiresAt = new Date(
      this.clock.now().getTime() + days * 24 * 60 * 60 * 1000,
    );
    const rotated = await this.repo.rotateSession(
      session.id,
      currentTokenHash,
      sha256Hex(rotatedRefreshToken),
      expiresAt,
    );
    if (!rotated) {
      throw unauthorized(
        'INVALID_REFRESH_TOKEN',
        'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      );
    }
    return {
      accessToken: await this.sign(
        account.id,
        household.id,
        account.role,
        session.id,
      ),
      refreshToken: rotatedRefreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.get<number>('JWT_ACCESS_TTL_SECONDS') ?? 900,
    };
  }

  async revokeByRefreshToken(rawRefreshToken: string): Promise<void> {
    const session = await this.repo.findSessionByTokenHash(
      sha256Hex(rawRefreshToken),
    );
    if (session && !session.revokedAt) {
      await this.repo.revokeSession(session.id);
    }
  }

  private sign(
    accountId: string,
    householdId: string,
    role: AccountRecord['role'],
    sessionId: string,
  ): Promise<string> {
    return this.jwt.signAsync({
      sub: accountId,
      householdId,
      role,
      sessionId,
    });
  }
}
