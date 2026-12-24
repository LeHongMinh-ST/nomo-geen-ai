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
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import {
  assertCsrf,
  buildAuthCookies,
  buildClearAuthCookies,
  type CookieReplyLike,
  type CookieRequestLike,
  CSRF_COOKIE_NAME,
  generateCsrfToken,
  REFRESH_COOKIE_NAME,
  readCsrfToken,
  readRefreshToken,
  requireRefreshToken,
} from '../../../shared/auth/auth-cookies.js';
import { CurrentAccount, Public } from '../../../shared/auth/decorators.js';
import { AuthService } from '../application/auth.service.js';
import type { AuthTokens } from '../application/token.service.js';
import { LoginDto, RegisterDto } from './auth.dto.js';

const CSRF_HEADER_DESCRIPTION = `Double-submit token; must match the readable ${CSRF_COOKIE_NAME} cookie.`;

function publicTokens(tokens: AuthTokens, csrfToken: string) {
  return {
    accessToken: tokens.accessToken,
    tokenType: tokens.tokenType,
    expiresIn: tokens.expiresIn,
    csrfToken,
  };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register household account; sets HttpOnly refresh + CSRF cookies',
  })
  async register(
    @Body() body: RegisterDto,
    @Res({ passthrough: true }) reply: CookieReplyLike,
  ) {
    const result = await this.auth.register(body);
    const csrfToken = this.setSessionCookies(reply, result.refreshToken);
    return {
      ...publicTokens(result, csrfToken),
      account: result.account,
      household: result.household,
    };
  }

  @Public()
  @HttpCode(200)
  @Post('login')
  @ApiOperation({
    summary:
      'Login with phone/email + password; sets HttpOnly refresh + CSRF cookies',
  })
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) reply: CookieReplyLike,
  ) {
    const result = await this.auth.login(body);
    const csrfToken = this.setSessionCookies(reply, result.refreshToken);
    return {
      ...publicTokens(result, csrfToken),
      account: result.account,
      household: result.household,
    };
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  @ApiOperation({
    summary: 'Rotate refresh cookie and issue a new access token',
  })
  @ApiHeader({
    name: 'X-CSRF-Token',
    required: true,
    description: CSRF_HEADER_DESCRIPTION,
  })
  @ApiResponse({
    status: 200,
    description: 'New access token; rotated refresh + CSRF cookies',
  })
  @ApiResponse({ status: 401, description: 'INVALID_REFRESH_TOKEN' })
  @ApiResponse({
    status: 403,
    description: 'CSRF_TOKEN_MISSING | CSRF_TOKEN_INVALID',
  })
  async refresh(
    @Req() request: CookieRequestLike,
    @Res({ passthrough: true }) reply: CookieReplyLike,
  ) {
    assertCsrf(request);
    const rawRefreshToken = requireRefreshToken(request);
    const tokens = await this.auth.refresh(rawRefreshToken);
    const csrfToken = this.setSessionCookies(reply, tokens.refreshToken);
    return publicTokens(tokens, csrfToken);
  }

  @Public()
  @Get('csrf')
  @ApiOperation({
    summary: 'Read the current CSRF double-submit token for the calling origin',
  })
  csrf(@Req() request: CookieRequestLike) {
    return { csrfToken: readCsrfToken(request) };
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  @ApiOperation({
    summary: 'Revoke refresh session and clear auth cookies',
  })
  @ApiHeader({
    name: 'X-CSRF-Token',
    required: true,
    description: CSRF_HEADER_DESCRIPTION,
  })
  @ApiResponse({
    status: 204,
    description: 'Session revoked and auth cookies cleared',
  })
  @ApiResponse({
    status: 403,
    description: 'CSRF_TOKEN_MISSING | CSRF_TOKEN_INVALID',
  })
  async logout(
    @Req() request: CookieRequestLike,
    @Res({ passthrough: true }) reply: CookieReplyLike,
  ): Promise<void> {
    assertCsrf(request);
    const rawRefreshToken = readRefreshToken(request);
    try {
      if (rawRefreshToken) {
        await this.auth.logoutByRefreshToken(rawRefreshToken);
      }
    } finally {
      reply.header(
        'Set-Cookie',
        buildClearAuthCookies(this.cookieSecure(), this.cookieDomain()),
      );
    }
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentAccount() actor: AuthenticatedActor) {
    return this.auth.me(actor.accountId);
  }

  private setSessionCookies(
    reply: CookieReplyLike,
    refreshToken: string,
  ): string {
    const days = this.config.get<number>('REFRESH_TTL_DAYS') ?? 30;
    const domain = this.cookieDomain();
    const csrfToken = generateCsrfToken();
    reply.header(
      'Set-Cookie',
      buildAuthCookies(refreshToken, csrfToken, {
        maxAgeSeconds: days * 24 * 60 * 60,
        secure: this.cookieSecure(),
        ...(domain ? { domain } : {}),
      }),
    );
    return csrfToken;
  }

  private cookieSecure(): boolean {
    return this.config.get<boolean>('COOKIE_SECURE') ?? true;
  }

  private cookieDomain(): string | undefined {
    const value = this.config.get<string>('COOKIE_DOMAIN')?.trim();
    return value ? value : undefined;
  }
}

export { REFRESH_COOKIE_NAME };
