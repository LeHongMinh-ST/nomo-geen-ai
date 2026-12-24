import { Module } from '@nestjs/common';
import { AdminAuthController } from './api/admin-auth.controller.js';
import { AdminAuthService } from './application/admin-auth.service.js';
import { LoginRateLimitService } from './application/login-rate-limit.service.js';

@Module({
  controllers: [AdminAuthController],
  providers: [AdminAuthService, LoginRateLimitService],
  exports: [AdminAuthService],
})
export class AdminAccessModule {}
