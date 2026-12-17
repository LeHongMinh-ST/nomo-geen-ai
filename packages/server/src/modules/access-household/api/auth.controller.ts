import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount, Public } from '../../../shared/auth/decorators.js';
import { AuthService } from '../application/auth.service.js';
import { LoginDto, RefreshTokenDto, RegisterDto } from './auth.dto.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() body: RegisterDto) {
    return this.auth.register(body);
  }

  @Public()
  @HttpCode(200)
  @Post('login')
  login(@Body() body: LoginDto) {
    return this.auth.login(body);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body() body: RefreshTokenDto) {
    return this.auth.refresh(body.refreshToken);
  }

  @ApiBearerAuth()
  @HttpCode(204)
  @Post('logout')
  async logout(@CurrentAccount() actor: AuthenticatedActor): Promise<void> {
    await this.auth.logout(actor.sessionId);
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentAccount() actor: AuthenticatedActor) {
    return this.auth.me(actor.accountId);
  }
}
