import { Module } from '@nestjs/common';
import { AuthController } from './api/auth.controller.js';
import { HouseholdController } from './api/household.controller.js';
import { AuthService } from './application/auth.service.js';
import { HouseholdService } from './application/household.service.js';
import { TokenService } from './application/token.service.js';
import { ACCESS_REPOSITORY } from './domain/household.js';
import { PrismaAccessRepository } from './infrastructure/prisma-access.repository.js';

@Module({
  controllers: [AuthController, HouseholdController],
  providers: [
    AuthService,
    TokenService,
    HouseholdService,
    {
      provide: ACCESS_REPOSITORY,
      useClass: PrismaAccessRepository,
    },
  ],
  exports: [HouseholdService],
})
export class AccessHouseholdModule {}
