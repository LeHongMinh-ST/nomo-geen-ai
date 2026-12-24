import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  AdminOnly,
  CurrentAdmin,
} from '../../../shared/auth/admin-auth.guard.js';
import {
  ADMIN_SESSION_MAX_MS,
  type AuthenticatedAdmin,
} from '../../../shared/auth/admin-auth.types.js';
import {
  ADMIN_COOKIE_NAMES,
  assertCsrf,
  buildAuthCookies,
  buildClearAuthCookies,
  type CookieReplyLike,
  type CookieRequestLike,
  CSRF_HEADER_NAME,
  generateCsrfToken,
  readCsrfToken,
  readRefreshToken,
  requireRefreshToken,
} from '../../../shared/auth/auth-cookies.js';
import { Public } from '../../../shared/auth/decorators.js';
import { AdminAuthService } from '../application/admin-auth.service.js';
import {
  clientAddressOf,
  LoginRateLimitService,
  type LoginRequestLike,
} from '../application/login-rate-limit.service.js';
import { AdminLoginDto } from './admin-auth.dto.js';

type AdminAuthRequestLike = CookieRequestLike & LoginRequestLike;

@ApiTags('admin-auth')
@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly rateLimit: LoginRateLimitService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @HttpCode(200)
  @Post('login')
  async login(
    @Req() request: AdminAuthRequestLike,
    @Body() body: AdminLoginDto,
    @Res({ passthrough: true }) reply: CookieReplyLike,
  ) {
    this.rateLimit.assertAllowed(clientAddressOf(request));
    const result = await this.auth.login(body);
    const csrfToken = this.setCookies(reply, result.refreshToken ?? '');
    return this.tokenResponse(result, csrfToken);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  @ApiHeader({ name: CSRF_HEADER_NAME, required: true })
  async refresh(
    @Req() request: CookieRequestLike,
    @Res({ passthrough: true }) reply: CookieReplyLike,
  ) {
    assertCsrf(request, ADMIN_COOKIE_NAMES);
    const raw = requireRefreshToken(request, ADMIN_COOKIE_NAMES);
    const result = await this.auth.refresh(raw);
    const csrfToken = result.refreshToken
      ? this.setCookies(reply, result.refreshToken)
      : (readCsrfToken(request, ADMIN_COOKIE_NAMES) ?? generateCsrfToken());
    return this.tokenResponse(result, csrfToken);
  }

  @Public()
  @Get('csrf')
  csrf(@Req() request: CookieRequestLike) {
    return { csrfToken: readCsrfToken(request, ADMIN_COOKIE_NAMES) };
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  @ApiHeader({ name: CSRF_HEADER_NAME, required: true })
  async logout(
    @Req() request: CookieRequestLike,
    @Res({ passthrough: true }) reply: CookieReplyLike,
  ): Promise<void> {
    assertCsrf(request, ADMIN_COOKIE_NAMES);
    const raw = readRefreshToken(request, ADMIN_COOKIE_NAMES);
    try {
      if (raw) await this.auth.logoutByRefreshToken(raw);
    } finally {
      reply.header(
        'Set-Cookie',
        buildClearAuthCookies(
          this.config.get<boolean>('COOKIE_SECURE') ?? true,
          undefined,
          ADMIN_COOKIE_NAMES,
        ),
      );
    }
  }

  @AdminOnly('ADMIN', 'EDITOR')
  @ApiBearerAuth()
  @Get('me')
  me(@CurrentAdmin() admin: AuthenticatedAdmin) {
    return {
      admin: {
        id: admin.adminId,
        email: admin.email,
        displayName: admin.displayName,
        role: admin.role,
      },
    };
  }

  private setCookies(reply: CookieReplyLike, refreshToken: string): string {
    const csrfToken = generateCsrfToken();
    reply.header(
      'Set-Cookie',
      buildAuthCookies(
        refreshToken,
        csrfToken,
        {
          maxAgeSeconds: Math.floor(ADMIN_SESSION_MAX_MS / 1000),
          secure: this.config.get<boolean>('COOKIE_SECURE') ?? true,
        },
        ADMIN_COOKIE_NAMES,
      ),
    );
    return csrfToken;
  }

  private tokenResponse(
    result: {
      accessToken: string;
      tokenType: 'Bearer';
      expiresIn: number;
      admin: unknown;
    },
    csrfToken: string,
  ) {
    return {
      accessToken: result.accessToken,
      tokenType: result.tokenType,
      expiresIn: result.expiresIn,
      csrfToken,
      admin: result.admin,
    };
  }
}
