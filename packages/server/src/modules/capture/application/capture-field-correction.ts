import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';
import { badRequest } from '../../../shared/errors/domain-error.js';
import { HOUSEHOLD_PROFILE_ERRORS } from '../../../shared/household/household-profile.js';
import {
  dateStringToUtcDate,
  isValidDateString,
} from '../../../shared/time/vietnam-time.js';
import { normalizeHouseholdProfilePatch } from '../../access-household/domain/household.js';
import type { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { assertPlannedStartDate } from '../../care-planning/domain/planned-start-date.js';
import type { ReferenceCatalogService } from '../../knowledge/application/reference-catalog.service.js';
import { refreshMissingRequired } from '../domain/capture-flow.js';
import {
  type ExistingHouseholdProfile,
  sameHouseholdValue,
} from '../domain/household-planner.js';
import type { CaptureDraftBuilder } from './drafting/capture-draft-builder.js';
import { renameAutoNamedSite } from './drafting/capture-draft-pure.js';
import {
  correctEditField,
  isEditDraft,
} from './drafting/capture-edit-draft.js';
import { releasePlannedStart } from './drafting/capture-garden-link.js';
import {
  canonicalGoalValues,
  canonicalSensitiveGroupValues,
  invalidateCropDependents,
  removeDraftField,
  SITE_TYPE_LABEL,
  setNestedValue,
  setProfileDraftField,
  siteDraftForUnit,
  speciesCatalogStatus,
} from './drafting/capture-support.js';

export interface FieldCorrection {
  path: string;
  value: unknown;
  source?: 'user_text' | 'user_chip' | 'user_voice';
}

/** Writes one corrected field into its draft, and into the drafts it affects. */
export async function applyFieldCorrection(
  services: {
    catalog: ReferenceCatalogService;
    carePlanning: CarePlanningService;
    drafts: CaptureDraftBuilder;
  },
  householdId: string,
  inputs: CaptureDraftInput[],
  targetInput: CaptureDraftInput,
  input: FieldCorrection,
  existingHousehold: ExistingHouseholdProfile,
): Promise<void> {
  const source = input.source ?? 'user_text';
  if (targetInput.entityType === 'HOUSEHOLD_PROFILE') {
    const isHouseholdUpdate =
      targetInput.payload.intent === 'update_household_profile';
    const setHouseholdField = (
      path: string,
      value: unknown,
      status: FieldProvenance['status'] = 'confirmed',
    ): void => {
      if (
        isHouseholdUpdate &&
        sameHouseholdValue(path, value, existingHousehold)
      ) {
        removeDraftField(targetInput, path);
        return;
      }
      setProfileDraftField(targetInput, path, value, source, status);
    };
    const setHouseholdLocationPart = (path: string, value: string): void => {
      // Equal-to-existing clearing only applies to full location pairs or
      // non-location fields. A single component can still form a changed
      // province/commune pair with the other draft side.
      setProfileDraftField(targetInput, path, value, source, 'confirmed');
    };
    const setHouseholdPair = (pair: {
      provinceCode: string;
      communeCode: string;
    }): void => {
      if (
        isHouseholdUpdate &&
        sameHouseholdValue(
          'provinceCode',
          pair.provinceCode,
          existingHousehold,
        ) &&
        sameHouseholdValue('communeCode', pair.communeCode, existingHousehold)
      ) {
        removeDraftField(targetInput, 'provinceCode');
        removeDraftField(targetInput, 'communeCode');
        return;
      }
      setProfileDraftField(
        targetInput,
        'provinceCode',
        pair.provinceCode,
        source,
        'confirmed',
      );
      setProfileDraftField(
        targetInput,
        'communeCode',
        pair.communeCode,
        source,
        'confirmed',
      );
    };
    if (
      input.path === 'location' ||
      input.path === 'provinceCode' ||
      input.path === 'communeCode'
    ) {
      if (input.path === 'location' || typeof input.value === 'string') {
        const raw = String(input.value ?? '').trim();
        const looksLikeCodes = /^[A-Za-z0-9_-]+$/.test(raw) && raw.length <= 10;
        const pairMatch = /^([A-Za-z0-9]{1,10})\|([A-Za-z0-9]{1,10})$/.exec(
          raw,
        );
        if (input.path !== 'location' && looksLikeCodes) {
          setHouseholdLocationPart(input.path, raw.toUpperCase());
        } else {
          let resolved: { provinceCode: string; communeCode: string } | null =
            null;
          if (pairMatch?.[1] && pairMatch[2]) {
            if (
              await services.catalog.isLocationPairValid(
                pairMatch[1],
                pairMatch[2],
              )
            ) {
              resolved = {
                provinceCode: pairMatch[1].toUpperCase(),
                communeCode: pairMatch[2].toUpperCase(),
              };
            }
          } else {
            resolved = await services.drafts.resolveLocationFromText(raw);
          }
          if (!resolved) {
            const { code, message } = HOUSEHOLD_PROFILE_ERRORS.locationNotFound;
            throw badRequest(code, message);
          }
          setHouseholdPair(resolved);
        }
      } else {
        const { code, message } = HOUSEHOLD_PROFILE_ERRORS.locationCodeInvalid;
        throw badRequest(code, message);
      }
    } else if (input.path === 'goals') {
      const values = canonicalGoalValues(input.value);
      setHouseholdField(
        'goals',
        normalizeHouseholdProfilePatch({ goals: values }).goals ?? [],
      );
    } else if (input.path === 'sensitiveGroups') {
      const values = canonicalSensitiveGroupValues(input.value);
      setHouseholdField(
        'sensitiveGroups',
        normalizeHouseholdProfilePatch({ sensitiveGroups: values })
          .sensitiveGroups ?? [],
      );
    } else if (
      input.path === 'displayName' ||
      input.path === 'provinceCode' ||
      input.path === 'communeCode'
    ) {
      setHouseholdField(input.path, input.value);
    } else {
      const { code, message } = HOUSEHOLD_PROFILE_ERRORS.invalidField;
      throw badRequest(code, message);
    }
    refreshMissingRequired(inputs, existingHousehold);
  } else if (isEditDraft(targetInput)) {
    correctEditField(
      targetInput,
      input.path,
      input.value,
      source,
      services.carePlanning.todayDate(),
    );
  } else if (
    input.path === 'startDate' &&
    targetInput.entityType === 'CARE_PLAN'
  ) {
    const day = String(input.value ?? '').slice(0, 10);
    if (!isValidDateString(day)) {
      throw badRequest('INVALID_START_DATE', 'Ngày bắt đầu không hợp lệ.');
    }
    assertPlannedStartDate(dateStringToUtcDate(day));
    const { payload, fieldProvenance, missingRequired, warnings } =
      await services.carePlanning.buildCaptureDraft({
        householdId: householdId,
        requestedUnitId: String(targetInput.payload.unitId ?? ''),
        startDate: day,
        source,
      });
    // Every task moves with the first day, so the card shows the new dates.
    Object.assign(targetInput, {
      payload,
      fieldProvenance,
      missingRequired,
      warnings,
    });
  } else if (
    input.path === 'speciesId' &&
    targetInput.payload.intent === 'create_crop_planting'
  ) {
    const entries = await services.catalog.resolveAlias(String(input.value));
    const speciesEntry = entries.find((entry) => entry.kind === 'SPECIES');
    if (!speciesEntry) {
      throw badRequest(
        'SPECIES_NOT_FOUND',
        'Không tìm thấy loài trong danh mục.',
      );
    }
    invalidateCropDependents(inputs, targetInput, 'species');
    setProfileDraftField(
      targetInput,
      'speciesId',
      speciesEntry.code ?? speciesEntry.id,
      source,
      'confirmed',
      { confidence: 1, rawValue: input.value },
    );
    setProfileDraftField(
      targetInput,
      'speciesLabel',
      speciesEntry.name,
      source,
      'confirmed',
      { confidence: 1, rawValue: input.value },
    );
    targetInput.payload.catalogStatus = speciesCatalogStatus(true);
    const siteDraft = siteDraftForUnit(inputs, targetInput);
    if (siteDraft && typeof siteDraft.payload.siteType === 'string') {
      setProfileDraftField(
        siteDraft,
        'name',
        `${SITE_TYPE_LABEL[siteDraft.payload.siteType] ?? 'Luống'} ${speciesEntry.name}`,
        source,
        'confirmed',
        { confidence: 1, rawValue: input.value },
      );
    }
  } else {
    if (
      input.path === 'areaM2' ||
      input.path === 'stockCount' ||
      input.path === 'headCount'
    ) {
      invalidateCropDependents(inputs, targetInput, 'scale');
    } else if (input.path === 'speciesLabel') {
      invalidateCropDependents(inputs, targetInput, 'species');
    }
    if (input.path === 'expectedStartAt') {
      const day = String(input.value ?? '').slice(0, 10);
      if (!isValidDateString(day)) {
        throw badRequest('INVALID_START_DATE', 'Ngày bắt đầu không hợp lệ.');
      }
      assertPlannedStartDate(dateStringToUtcDate(day));
      releasePlannedStart(inputs, targetInput.payload.expectedStartAt);
    }
    setNestedValue(targetInput.payload, input.path, input.value);
    const existing = targetInput.fieldProvenance.find(
      (entry) => entry.path === input.path,
    );
    const entry: FieldProvenance = {
      path: input.path,
      value: input.value,
      source,
      status: 'confirmed',
      // The old quote ("2 sào") no longer explains the new number.
      rawValue: input.value,
    };
    if (existing) Object.assign(existing, entry);
    else targetInput.fieldProvenance.push(entry);
    if (input.path === 'siteType') renameAutoNamedSite(inputs, targetInput);
  }
  if (input.path === 'unitId') {
    delete targetInput.payload.siteId;
  }
  if (input.path === 'siteId') {
    delete targetInput.payload.unitId;
  }
}
