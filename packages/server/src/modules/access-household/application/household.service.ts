import { Inject, Injectable } from '@nestjs/common';
import type { ConsentType } from '@prisma/client';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import {
  badRequest,
  forbidden,
  notFound,
} from '../../../shared/errors/domain-error.js';
import {
  ACCESS_REPOSITORY,
  type AccessRepository,
  type HouseholdPreferences,
  normalizeHouseholdPreferences,
  normalizeHouseholdProfilePatch,
  normalizeHouseholdSafetyProfile,
} from '../domain/household.js';

export type HouseholdUpdate =
  | { kind: 'details'; patch: object }
  | { kind: 'profile'; displayName: string }
  | { kind: 'location'; provinceCode: string; communeCode: string }
  | { kind: 'preferences'; patch: Partial<HouseholdPreferences> }
  | { kind: 'safety-profile'; safetyProfile: Record<string, unknown> | null };

export type ConsentChange =
  | { action: 'grant'; type: ConsentType; version: string }
  | { action: 'revoke'; type: ConsentType };

@Injectable()
export class HouseholdService {
  constructor(
    @Inject(ACCESS_REPOSITORY) private readonly repo: AccessRepository,
  ) {}

  async getHousehold(householdId: string) {
    const household = await this.requireHousehold(householdId);
    const consents = await this.repo.listConsents(householdId);
    return { household, consents };
  }

  /** Sensitive household profile (groups/safetyProfile) is owner-only. */
  async getHouseholdForActor(actor: AuthenticatedActor) {
    const result = await this.getHousehold(actor.householdId);
    if (result.household.ownerAccountId !== actor.accountId) {
      throw forbidden(
        'HOUSEHOLD_FORBIDDEN',
        'Chỉ chủ hộ được xem thông tin hồ sơ hộ.',
      );
    }
    return result;
  }

  async updateHousehold(householdId: string, update: HouseholdUpdate) {
    switch (update.kind) {
      case 'details':
        return this.updateHouseholdProfile(householdId, update.patch);
      case 'profile':
        return this.updateProfile(householdId, update.displayName);
      case 'location':
        return this.updateLocation(
          householdId,
          update.provinceCode,
          update.communeCode,
        );
      case 'preferences':
        return this.updatePreferences(householdId, update.patch);
      case 'safety-profile':
        return this.updateSafetyProfile(householdId, update.safetyProfile);
    }
  }

  listConsents(householdId: string) {
    return this.repo.listConsents(householdId);
  }

  changeConsent(householdId: string, change: ConsentChange) {
    return change.action === 'grant'
      ? this.grantConsent(householdId, change.type, change.version)
      : this.revokeConsent(householdId, change.type);
  }

  findActiveLocations() {
    return this.repo.listActiveLocations();
  }

  findActiveHouseholdIdsForAlert(
    provinceCodes: string[],
    communeCodes: string[],
  ) {
    return this.repo.findActiveHouseholdIdsForAlert(
      provinceCodes,
      communeCodes,
    );
  }

  private async requireHousehold(householdId: string) {
    const household = await this.repo.findHouseholdById(householdId);
    if (!household) {
      throw notFound('HOUSEHOLD_NOT_FOUND', 'Không tìm thấy hộ gia đình.');
    }
    return household;
  }

  private async updateHouseholdProfile(householdId: string, rawPatch: object) {
    const patch = normalizeHouseholdProfilePatch(
      rawPatch as Record<string, unknown>,
    );
    return this.repo.updateHouseholdDetails(householdId, patch);
  }

  private async updateProfile(householdId: string, displayName: string) {
    const patch = normalizeHouseholdProfilePatch({ displayName });
    return this.repo.updateHouseholdProfile(
      householdId,
      patch.displayName ?? displayName,
    );
  }

  private async updateLocation(
    householdId: string,
    provinceCode: string,
    communeCode: string,
  ) {
    const patch = normalizeHouseholdProfilePatch({
      provinceCode,
      communeCode,
    });
    return this.repo.updateHouseholdLocation(
      householdId,
      patch.provinceCode ?? provinceCode,
      patch.communeCode ?? communeCode,
    );
  }

  private async updatePreferences(
    householdId: string,
    patch: Partial<HouseholdPreferences>,
  ) {
    const current = await this.requireHousehold(householdId);
    const currentPreferences: HouseholdPreferences = {
      textScale: current.textScale as HouseholdPreferences['textScale'],
      voiceEnabled: current.voiceEnabled,
      notifyWeather: current.notifyWeather,
      notifyDiagnosis: current.notifyDiagnosis,
      notifyCapture: current.notifyCapture,
      reminderEnabled: current.reminderEnabled,
      quietHoursStart: current.quietHoursStart,
      quietHoursEnd: current.quietHoursEnd,
    };
    const next = normalizeHouseholdPreferences(currentPreferences, patch);
    return this.repo.updateHouseholdPreferences(householdId, next);
  }

  private async updateSafetyProfile(
    householdId: string,
    safetyProfile: Record<string, unknown> | null,
  ) {
    const update = normalizeHouseholdSafetyProfile(safetyProfile);
    return this.repo.updateHouseholdSafetyProfile(householdId, update);
  }

  private async grantConsent(
    householdId: string,
    type: ConsentType,
    version: string,
  ) {
    if (!version.trim()) {
      throw badRequest('INVALID_CONSENT_VERSION', 'Phiên bản consent rỗng.');
    }
    return this.repo.grantConsent(householdId, type, version.trim());
  }

  private async revokeConsent(householdId: string, type: ConsentType) {
    const revoked = await this.repo.revokeConsent(householdId, type);
    if (!revoked) {
      throw notFound(
        'CONSENT_NOT_FOUND',
        'Không có consent đang hiệu lực cho loại này.',
      );
    }
    return revoked;
  }
}
