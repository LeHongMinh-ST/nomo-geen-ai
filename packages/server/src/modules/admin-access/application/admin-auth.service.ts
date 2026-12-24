import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AdminUser } from '@prisma/client';
import bcrypt from 'bcrypt';
import {
  ADMIN_REFRESH_REUSE_WINDOW_MS,
  ADMIN_SESSION_IDLE_MS,
  ADMIN_SESSION_MAX_MS,
} from '../../../shared/auth/admin-auth.types.js';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { unauthorized } from '../../../shared/errors/domain-error.js';
import { sha256Hex } from '../../../shared/text/text.util.js';

const BCRYPT_ROUNDS = 10;
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('nomo-admin-timing-dummy', 10);

export interface SafeAdmin {
  id: string;
  email: string;
  displayName: string;
  role: AdminUser['role'];
}

export interface AdminAuthTokens {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  /** Raw refresh token when the session rotated; null on a replay window. */
  refreshToken: string | null;
  admin: SafeAdmin;
}

function toSafeAdmin(admin: AdminUser): SafeAdmin {
  return {
    id: admin.id,
    email: admin.email,
    displayName: admin.displayName,
    role: admin.role,
  };
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async login(input: {
    email: string;
    password: string;
  }): Promise<AdminAuthTokens> {
    const email = input.email.trim().toLowerCase();
    const admin = await this.prisma.adminUser.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    const passwordOk = await bcrypt.compare(
      input.password,
      admin?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!admin || !passwordOk || !admin.isActive) {
      throw unauthorized(
        'INVALID_CREDENTIALS',
        'Email hoặc mật khẩu không đúng.',
      );
    }
    const now = this.clock.now();
    const refreshToken = randomBytes(32).toString('hex');
    const session = await this.prisma.adminSession.create({
      data: {
        adminUserId: admin.id,
        tokenHash: sha256Hex(refreshToken),
        createdAt: now,
        expiresAt: new Date(now.getTime() + ADMIN_SESSION_IDLE_MS),
        lastUsedAt: now,
      },
    });
    return {
      ...(await this.issueAccess(admin, session.id)),
      refreshToken,
      admin: toSafeAdmin(admin),
    };
  }

  async refresh(rawRefreshToken: string): Promise<AdminAuthTokens> {
    const tokenHash = sha256Hex(rawRefreshToken);
    const session = await this.prisma.adminSession.findFirst({
      where: { OR: [{ tokenHash }, { previousTokenHash: tokenHash }] },
      include: { adminUser: true },
    });
    const nowMs = this.clock.now().getTime();
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= nowMs ||
      session.createdAt.getTime() + ADMIN_SESSION_MAX_MS <= nowMs ||
      !session.adminUser.isActive
    ) {
      throw unauthorized(
        'INVALID_REFRESH_TOKEN',
        'Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.',
      );
    }
    if (session.tokenHash !== tokenHash) {
      const rotatedAt = session.rotatedAt?.getTime() ?? 0;
      if (nowMs - rotatedAt > ADMIN_REFRESH_REUSE_WINDOW_MS) {
        await this.revokeSession(session.id, nowMs);
        throw unauthorized(
          'INVALID_REFRESH_TOKEN',
          'Phiên quản trị đã bị thu hồi.',
        );
      }
      return {
        ...(await this.issueAccess(session.adminUser, session.id)),
        refreshToken: null,
        admin: toSafeAdmin(session.adminUser),
      };
    }
    const nextRefreshToken = randomBytes(32).toString('hex');
    const nextExpiresAt = new Date(
      Math.min(
        nowMs + ADMIN_SESSION_IDLE_MS,
        session.createdAt.getTime() + ADMIN_SESSION_MAX_MS,
      ),
    );
    const updated = await this.prisma.adminSession.updateMany({
      where: { id: session.id, tokenHash, revokedAt: null },
      data: {
        tokenHash: sha256Hex(nextRefreshToken),
        previousTokenHash: tokenHash,
        rotatedAt: new Date(nowMs),
        expiresAt: nextExpiresAt,
        lastUsedAt: new Date(nowMs),
      },
    });
    if (updated.count === 0) {
      const current = await this.prisma.adminSession.findUnique({
        where: { id: session.id },
      });
      if (
        current &&
        !current.revokedAt &&
        current.previousTokenHash === tokenHash &&
        current.rotatedAt &&
        nowMs - current.rotatedAt.getTime() <= ADMIN_REFRESH_REUSE_WINDOW_MS
      ) {
        return {
          ...(await this.issueAccess(session.adminUser, session.id)),
          refreshToken: null,
          admin: toSafeAdmin(session.adminUser),
        };
      }
      throw unauthorized(
        'INVALID_REFRESH_TOKEN',
        'Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.',
      );
    }
    return {
      ...(await this.issueAccess(session.adminUser, session.id)),
      refreshToken: nextRefreshToken,
      admin: toSafeAdmin(session.adminUser),
    };
  }

  async logoutByRefreshToken(rawRefreshToken: string): Promise<void> {
    const tokenHash = sha256Hex(rawRefreshToken);
    const session = await this.prisma.adminSession.findFirst({
      where: { OR: [{ tokenHash }, { previousTokenHash: tokenHash }] },
      select: { id: true },
    });
    if (session) {
      await this.revokeSession(session.id, this.clock.now().getTime());
    }
  }

  private async revokeSession(id: string, nowMs: number): Promise<void> {
    await this.prisma.adminSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date(nowMs) },
    });
  }

  private async issueAccess(admin: AdminUser, sessionId: string) {
    const accessToken = await this.jwt.signAsync({
      sub: admin.id,
      sessionId,
      typ: 'admin',
    });
    return {
      accessToken,
      tokenType: 'Bearer' as const,
      expiresIn: this.config.get<number>('JWT_ACCESS_TTL_SECONDS') ?? 900,
    };
  }
}

export { BCRYPT_ROUNDS };
