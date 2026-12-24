import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { AdminRole } from '@prisma/client';
import { CLOCK, type Clock } from '../clock/clock.js';
import { PrismaService } from '../database/prisma.service.js';
import { forbidden, unauthorized } from '../errors/domain-error.js';
import {
  ADMIN_SESSION_MAX_MS,
  type AdminJwtPayload,
  type AuthenticatedAdmin,
} from './admin-auth.types.js';
import { Public } from './decorators.js';

export const ADMIN_ROLES_KEY = 'adminRoles';

interface RequestWithAdmin {
  headers: { authorization?: string | string[] };
  admin?: AuthenticatedAdmin;
}

function bearerTokenOf(header: string | string[] | undefined): string | null {
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return null;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return match?.[1]?.trim() || null;
}

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithAdmin>();
    const token = bearerTokenOf(request.headers.authorization);
    if (!token) {
      throw unauthorized(
        'UNAUTHENTICATED',
        'Vui lòng đăng nhập bằng tài khoản quản trị.',
      );
    }
    let payload: Partial<AdminJwtPayload>;
    try {
      payload = await this.jwt.verifyAsync<Partial<AdminJwtPayload>>(token, {
        secret: this.config.get<string>('JWT_ACCESS_SECRET') ?? '',
      });
    } catch {
      throw unauthorized(
        'UNAUTHENTICATED',
        'Phiên quản trị không còn hiệu lực.',
      );
    }
    if (
      payload.typ !== 'admin' ||
      typeof payload.sub !== 'string' ||
      typeof payload.sessionId !== 'string'
    ) {
      throw unauthorized(
        'UNAUTHENTICATED',
        'Phiên quản trị không còn hiệu lực.',
      );
    }
    const session = await this.prisma.adminSession.findUnique({
      where: { id: payload.sessionId },
      include: { adminUser: true },
    });
    const now = this.clock.now().getTime();
    if (
      !session ||
      session.adminUserId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt.getTime() <= now ||
      session.createdAt.getTime() + ADMIN_SESSION_MAX_MS <= now ||
      !session.adminUser.isActive
    ) {
      throw unauthorized(
        'ADMIN_SESSION_INVALID',
        'Phiên quản trị không còn hiệu lực.',
      );
    }
    const roles = this.reflector.getAllAndOverride<AdminRole[]>(
      ADMIN_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    ) ?? ['ADMIN'];
    if (!roles.includes(session.adminUser.role)) {
      throw forbidden(
        'FORBIDDEN',
        'Bạn không có quyền thực hiện thao tác này.',
      );
    }
    request.admin = {
      adminId: session.adminUser.id,
      sessionId: session.id,
      role: session.adminUser.role,
      email: session.adminUser.email,
      displayName: session.adminUser.displayName,
    };
    return true;
  }
}

/**
 * Marks a route as admin-only. Routes without an explicit role list are
 * ADMIN-only; content editing routes pass `('ADMIN', 'EDITOR')`.
 */
export const AdminOnly = (...roles: AdminRole[]) =>
  applyDecorators(
    Public(),
    UseGuards(AdminAuthGuard),
    SetMetadata(ADMIN_ROLES_KEY, roles.length > 0 ? roles : ['ADMIN']),
  );

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedAdmin => {
    const request = context.switchToHttp().getRequest<RequestWithAdmin>();
    if (!request.admin) {
      throw new Error('CurrentAdmin used on a non-admin route');
    }
    return request.admin;
  },
);
