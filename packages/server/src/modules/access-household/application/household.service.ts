import { Inject, Injectable } from '@nestjs/common';
import type { ConsentType } from '@prisma/client';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import {
  ACCESS_REPOSITORY,
  type AccessRepository,
  assertDisplayName,
  type HouseholdPreferences,
  normalizeHouseholdProfilePatch,
  requireHousehold,
  TEXT_SCALES,
  validateLocation,
  validateQuietHours,
} from '../domain/household.js';

@Injectable()
export class HouseholdService {
  constructor(
    @Inject(ACCESS_REPOSITORY) private readonly repo: AccessRepository,
  ) {}

  async getHousehold(householdId: string) {
    const household = requireHousehold(
      await this.repo.findHouseholdById(householdId),
    );
    const consents = await this.repo.listConsents(householdId);
    return { household, consents };
  }

  async updateProfile(householdId: string, displayName: string) {
    const name = assertDisplayName(displayName);
    return this.repo.updateHouseholdProfile(householdId, name);
  }

  async updateLocation(
    householdId: string,
    provinceCode: string,
    communeCode: string,
  ) {
    const location = validateLocation(provinceCode, communeCode);
    return this.repo.updateHouseholdLocation(
      householdId,
      location.provinceCode,
      location.communeCode,
    );
  }

  async updatePreferences(
    householdId: string,
    patch: Partial<HouseholdPreferences>,
  ) {
    const current = requireHousehold(
      await this.repo.findHouseholdById(householdId),
    );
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
    const next: HouseholdPreferences = { ...currentPreferences };
    for (const key of Object.keys(patch) as Array<keyof HouseholdPreferences>) {
      const value = patch[key];
      if (value !== undefined) {
        (next as unknown as Record<string, unknown>)[key] = value;
      }
    }
    if (!TEXT_SCALES.includes(next.textScale)) {
      throw badRequest(
        'INVALID_TEXT_SCALE',
        'Mức chữ chỉ hỗ trợ normal hoặc large.',
      );
    }
    const quietHours = validateQuietHours(
      next.quietHoursStart,
      next.quietHoursEnd,
    );
    next.quietHoursStart = quietHours.quietHoursStart;
    next.quietHoursEnd = quietHours.quietHoursEnd;
    return this.repo.updateHouseholdPreferences(householdId, next);
  }

  async updateSafetyProfile(
    householdId: string,
    safetyProfile: Record<string, unknown> | null,
  ) {
    return this.repo.updateHouseholdSafetyProfile(householdId, safetyProfile);
  }

  async updateHouseholdProfile(householdId: string, rawPatch: object) {
    const patch = normalizeHouseholdProfilePatch(
      rawPatch as Record<string, unknown>,
    );
    return this.repo.updateHouseholdDetails(householdId, patch);
  }

  listConsents(householdId: string) {
    return this.repo.listConsents(householdId);
  }

  async grantConsent(householdId: string, type: ConsentType, version: string) {
    if (!version.trim()) {
      throw badRequest('INVALID_CONSENT_VERSION', 'Phiên bản consent rỗng.');
    }
    return this.repo.grantConsent(householdId, type, version.trim());
  }

  async revokeConsent(householdId: string, type: ConsentType) {
    const revoked = await this.repo.revokeConsent(householdId, type);
    if (!revoked) {
      throw notFound(
        'CONSENT_NOT_FOUND',
        'Không có consent đang hiệu lực cho loại này.',
      );
    }
    return revoked;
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
}
