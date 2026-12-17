import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthenticatedActor, JwtPayload } from './auth.types.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_ACCESS_SECRET') ?? '',
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedActor> {
    const session = await this.prisma.authSession.findUnique({
      where: { id: payload.sessionId },
      include: { account: { select: { status: true, role: true } } },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now() ||
      session.accountId !== payload.sub ||
      session.account.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException({
        code: 'SESSION_INVALID',
        message: 'Phiên đăng nhập không còn hiệu lực.',
      });
    }
    return {
      accountId: session.accountId,
      householdId: payload.householdId,
      role: session.account.role,
      sessionId: session.id,
    };
  }
}
