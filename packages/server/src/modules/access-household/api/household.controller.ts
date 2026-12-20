import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConsentType } from '@prisma/client';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { HouseholdService } from '../application/household.service.js';
import {
  GrantConsentDto,
  UpdateHouseholdDto,
  UpdateLocationDto,
  UpdatePreferencesDto,
  UpdateProfileDto,
  UpdateSafetyProfileDto,
} from './household.dto.js';

@ApiBearerAuth()
@ApiTags('household')
@Controller('households/me')
export class HouseholdController {
  constructor(private readonly households: HouseholdService) {}

  @Get()
  get(@CurrentAccount() actor: AuthenticatedActor) {
    return this.households.getHousehold(actor.householdId);
  }

  @Patch()
  updateHousehold(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: UpdateHouseholdDto,
  ) {
    return this.households.updateHousehold(actor.householdId, {
      kind: 'details',
      patch: body,
    });
  }

  @Patch('profile')
  updateProfile(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: UpdateProfileDto,
  ) {
    return this.households.updateHousehold(actor.householdId, {
      kind: 'profile',
      displayName: body.displayName,
    });
  }

  @Patch('location')
  updateLocation(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: UpdateLocationDto,
  ) {
    return this.households.updateHousehold(actor.householdId, {
      kind: 'location',
      provinceCode: body.provinceCode,
      communeCode: body.communeCode,
    });
  }

  @Patch('preferences')
  updatePreferences(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: UpdatePreferencesDto,
  ) {
    return this.households.updateHousehold(actor.householdId, {
      kind: 'preferences',
      patch: body,
    });
  }

  @Patch('safety-profile')
  updateSafetyProfile(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: UpdateSafetyProfileDto,
  ) {
    return this.households.updateHousehold(actor.householdId, {
      kind: 'safety-profile',
      safetyProfile: body.safetyProfile ?? null,
    });
  }

  @Get('consents')
  consents(@CurrentAccount() actor: AuthenticatedActor) {
    return this.households.listConsents(actor.householdId);
  }

  @Post('consents')
  grantConsent(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: GrantConsentDto,
  ) {
    return this.households.changeConsent(actor.householdId, {
      action: 'grant',
      type: body.type,
      version: body.version,
    });
  }

  @Delete('consents/:type')
  revokeConsent(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('type', new ParseEnumPipe(ConsentType)) type: ConsentType,
  ) {
    return this.households.changeConsent(actor.householdId, {
      action: 'revoke',
      type,
    });
  }
}
