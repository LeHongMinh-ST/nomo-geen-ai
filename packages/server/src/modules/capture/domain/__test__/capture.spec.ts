import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { ALLOWED_CAPTURE_INTENTS } from '../capture.types.js';
import { assertTransition, canTransition } from '../capture-state-machine.js';
import {
  assertValidDrafts,
  assertValidHouseholdLocations,
  computeMissingRequired,
  isSafetyBlocked,
  recomputeMissingRequired,
} from '../draft-validator.js';

describe('Capture domain', () => {
  it('enforces state transitions', () => {
    expect(canTransition('COLLECTING', 'CLARIFYING')).toBe(true);
    expect(canTransition('CONFIRMING', 'COMMITTING')).toBe(true);
    expect(() => assertTransition('DONE', 'CONFIRMING')).toThrow(
      /Không thể chuyển/,
    );
  });

  it('computes missing required slots and rejects llm_guess provenance', () => {
    const drafts: CaptureDraftInput[] = [
      {
        operation: 'CREATE',
        entityType: 'PRODUCTION_UNIT',
        payload: {
          intent: 'create_crop_planting',
          startDate: new Date().toISOString(),
        },
        fieldProvenance: [],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      },
    ];
    recomputeMissingRequired(drafts);
    expect(computeMissingRequired(drafts)).toEqual(['species']);

    const draft = drafts[0];
    if (!draft) throw new Error('Expected a draft');
    draft.payload.speciesId = 'CROP_CABBAGE_SWEET';
    draft.payload.speciesLabel = 'Cải ngọt';
    draft.fieldProvenance = [
      {
        path: 'speciesId',
        value: 'CROP_CABBAGE_SWEET',
        source: 'llm_guess',
        status: 'auto',
      },
    ];
    expect(() => assertValidDrafts(drafts)).toThrow(/nguồn gốc/i);
  });

  it('validates farm profile drafts, provenance and update target/version', () => {
    expect(ALLOWED_CAPTURE_INTENTS).toEqual(
      expect.arrayContaining(['declare_farm_profile', 'update_farm_profile']),
    );
    const draft: CaptureDraftInput = {
      operation: 'CREATE',
      entityType: 'FARM_PROFILE',
      payload: {
        intent: 'declare_farm_profile',
        areaM2: 100,
      },
      fieldProvenance: [
        {
          path: 'areaM2',
          value: 100,
          source: 'user_text',
          status: 'auto',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([draft]);
    expect(draft.missingRequired).toEqual(['farmName', 'location']);

    draft.payload.displayName = 'Vườn nhà Lan';
    draft.payload.provinceCode = '01';
    draft.payload.communeCode = '00001';
    draft.fieldProvenance.push(
      {
        path: 'displayName',
        value: 'Vườn nhà Lan',
        source: 'user_text',
        status: 'auto',
      },
      {
        path: 'provinceCode',
        value: '01',
        source: 'user_text',
        status: 'auto',
      },
      {
        path: 'communeCode',
        value: '00001',
        source: 'user_text',
        status: 'auto',
      },
    );
    recomputeMissingRequired([draft]);
    expect(draft.missingRequired).toEqual([]);
    expect(() => assertValidDrafts([draft])).not.toThrow();

    const missingProvenance: CaptureDraftInput = {
      ...draft,
      fieldProvenance: draft.fieldProvenance.filter(
        (entry) => entry.path !== 'communeCode',
      ),
    };
    expect(() => assertValidDrafts([missingProvenance])).toThrow(/nguồn gốc/i);

    const updateDraft: CaptureDraftInput = {
      operation: 'UPDATE',
      entityType: 'FARM_PROFILE',
      targetId: '01900000-0000-7000-8000-000000000999',
      baseVersion: 2,
      payload: { intent: 'update_farm_profile', areaM2: 150 },
      fieldProvenance: [
        {
          path: 'areaM2',
          value: 150,
          source: 'user_text',
          status: 'confirmed',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([updateDraft]);
    expect(updateDraft.missingRequired).toEqual([]);
    expect(() => assertValidDrafts([updateDraft])).not.toThrow();

    const updateWithoutVersion: CaptureDraftInput = {
      ...updateDraft,
      baseVersion: undefined,
      payload: { intent: 'update_farm_profile', areaM2: 150 },
    };
    recomputeMissingRequired([updateWithoutVersion]);
    expect(updateWithoutVersion.missingRequired).toEqual(['profile']);

    const archivedWithoutLocation: CaptureDraftInput = {
      operation: 'CREATE',
      entityType: 'FARM_PROFILE',
      payload: {
        intent: 'declare_farm_profile',
        displayName: 'Vườn cũ',
        status: 'ARCHIVED',
      },
      fieldProvenance: [
        {
          path: 'displayName',
          value: 'Vườn cũ',
          source: 'user_text',
          status: 'auto',
        },
        {
          path: 'status',
          value: 'ARCHIVED',
          source: 'user_text',
          status: 'auto',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([archivedWithoutLocation]);
    expect(archivedWithoutLocation.missingRequired).toEqual(['location']);
    expect(() => assertValidDrafts([archivedWithoutLocation])).toThrow(
      /thiếu thông tin/i,
    );
  });

  it('allows unverified species but rejects marking them VERIFIED', () => {
    const unverified: CaptureDraftInput = {
      operation: 'CREATE',
      entityType: 'PRODUCTION_UNIT',
      payload: {
        intent: 'create_crop_planting',
        speciesLabel: 'Cây lạ',
        catalogStatus: 'UNVERIFIED',
        startDate: new Date().toISOString(),
      },
      fieldProvenance: [
        {
          path: 'speciesLabel',
          value: 'Cây lạ',
          source: 'user_text',
          status: 'auto',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([unverified]);
    expect(unverified.missingRequired).toEqual([]);
    expect(() => assertValidDrafts([unverified])).not.toThrow();

    const falselyVerified: CaptureDraftInput = {
      ...unverified,
      payload: {
        ...unverified.payload,
        catalogStatus: 'VERIFIED',
      },
    };
    expect(() => assertValidDrafts([falselyVerified])).toThrow(
      /thiếu thông tin|danh mục/,
    );
  });

  it('only blocks prescription requests, not recorded-application questions', () => {
    expect(
      isSafetyBlocked('Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?'),
    ).toBe(false);
    expect(isSafetyBlocked('Phun thuốc liều bao nhiêu cho cải?')).toBe(true);
    expect(isSafetyBlocked('Hướng dẫn dùng thuốc trừ sâu')).toBe(true);
  });

  it('rejects impossible appliedAt calendar datetime in input application draft', () => {
    const draft: CaptureDraftInput = {
      operation: 'CREATE',
      entityType: 'EVENT_LOG',
      payload: {
        intent: 'record_input_application',
        eventType: 'pesticide_application',
        unitId: 'unit-1',
        productKey: 'TEST_PRODUCT',
        appliedAt: '2026-02-31T10:00',
        outputType: 'PRODUCE',
      },
      fieldProvenance: [
        {
          path: 'productKey',
          value: 'TEST_PRODUCT',
          source: 'user_text',
          status: 'confirmed',
        },
        {
          path: 'appliedAt',
          value: '2026-02-31T10:00',
          source: 'user_text',
          status: 'confirmed',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([draft]);
    expect(() => assertValidDrafts([draft])).toThrow(/hợp lệ/);
  });

  it('rejects unsafe chemical payload', () => {
    const drafts: CaptureDraftInput[] = [
      {
        operation: 'CREATE',
        entityType: 'EVENT_LOG',
        payload: {
          intent: 'log_care_event',
          eventType: 'watering',
          unitId: 'unit-1',
          pesticide: 'abc',
        },
        fieldProvenance: [
          {
            path: 'eventType',
            value: 'watering',
            source: 'user_voice',
            status: 'auto',
          },
        ],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      },
    ];
    expect(() => assertValidDrafts(drafts)).toThrow(/thuốc|hóa chất/i);
  });

  it('validates household profile slots, enums, field allow-list and provenance', () => {
    const provenance = (keys: string[]) =>
      keys.map((path) => ({
        path,
        value: 'x',
        source: 'user_text' as const,
        status: 'confirmed' as const,
      }));
    const onboarding = (
      payload: Record<string, unknown>,
      fields = Object.keys(payload).filter(
        (key) => key !== 'intent' && key !== 'rawText',
      ),
    ): CaptureDraftInput => ({
      operation: 'UPDATE',
      entityType: 'HOUSEHOLD_PROFILE',
      targetId: 'household-1',
      payload: { intent: 'onboarding_conversation', ...payload },
      fieldProvenance: provenance(fields),
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    });

    const valid = onboarding({
      displayName: 'Hộ nhà Lan',
      provinceCode: '01',
      communeCode: '00004',
      goals: ['family_food', 'market_sale'],
      sensitiveGroups: ['children'],
    });
    recomputeMissingRequired([valid]);
    expect(valid.missingRequired).toEqual([]);
    expect(() => assertValidDrafts([valid])).not.toThrow();

    const noLocation = onboarding({}, []);
    recomputeMissingRequired([noLocation]);
    expect(noLocation.missingRequired).toEqual(['householdLocation']);
    expect(() => assertValidDrafts([noLocation])).toThrow(
      expect.objectContaining({ code: 'DRAFT_MISSING_REQUIRED' }),
    );

    const onlyProvince = onboarding({ provinceCode: '01' });
    recomputeMissingRequired([onlyProvince]);
    expect(onlyProvince.missingRequired).toEqual(['householdLocation']);

    const updateEmpty: CaptureDraftInput = {
      operation: 'UPDATE',
      entityType: 'HOUSEHOLD_PROFILE',
      targetId: 'household-1',
      payload: { intent: 'update_household_profile' },
      fieldProvenance: [],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([updateEmpty]);
    expect(updateEmpty.missingRequired).toEqual(['householdProfileUpdate']);
    expect(() => assertValidDrafts([updateEmpty])).toThrow(
      expect.objectContaining({ code: 'DRAFT_MISSING_REQUIRED' }),
    );

    const updateValid: CaptureDraftInput = {
      ...updateEmpty,
      payload: { intent: 'update_household_profile', goals: ['safe_produce'] },
      fieldProvenance: provenance(['goals']),
    };
    recomputeMissingRequired([updateValid]);
    expect(() => assertValidDrafts([updateValid])).not.toThrow();

    const wrongEntity = { ...valid, entityType: 'FARM_PROFILE' as const };
    expect(() => assertValidDrafts([wrongEntity])).toThrow(
      expect.objectContaining({ code: 'ENTITY_TYPE_MISMATCH' }),
    );

    const wrongOperation = { ...valid, operation: 'CREATE' as const };
    expect(() => assertValidDrafts([wrongOperation])).toThrow(
      expect.objectContaining({ code: 'OPERATION_MISMATCH' }),
    );

    const invalidField = onboarding(
      { provinceCode: '01', communeCode: '00004', districtCode: '01001' },
      ['provinceCode', 'communeCode', 'districtCode'],
    );
    expect(() => assertValidDrafts([invalidField])).toThrow(
      expect.objectContaining({ code: 'INVALID_HOUSEHOLD_PROFILE_FIELD' }),
    );

    const invalidGoal = onboarding(
      { provinceCode: '01', communeCode: '00004', goals: ['organic'] },
      ['provinceCode', 'communeCode', 'goals'],
    );
    expect(() => assertValidDrafts([invalidGoal])).toThrow(
      expect.objectContaining({ code: 'INVALID_HOUSEHOLD_GOAL' }),
    );

    const invalidGroup = onboarding(
      {
        provinceCode: '01',
        communeCode: '00004',
        sensitiveGroups: ['diabetes'],
      },
      ['provinceCode', 'communeCode', 'sensitiveGroups'],
    );
    expect(() => assertValidDrafts([invalidGroup])).toThrow(
      expect.objectContaining({ code: 'INVALID_SENSITIVE_GROUP' }),
    );

    for (const displayName of ['   ', 'x'.repeat(161)]) {
      const invalidName = onboarding(
        { provinceCode: '01', communeCode: '00004', displayName },
        ['provinceCode', 'communeCode', 'displayName'],
      );
      expect(() => assertValidDrafts([invalidName])).toThrow(
        expect.objectContaining({ code: 'INVALID_DISPLAY_NAME' }),
      );
    }

    const missingProvenance = onboarding(
      { provinceCode: '01', communeCode: '00004', displayName: 'Hộ' },
      ['provinceCode', 'communeCode'],
    );
    expect(() => assertValidDrafts([missingProvenance])).toThrow(
      expect.objectContaining({ code: 'PROVENANCE_REQUIRED' }),
    );

    const guessedProvenance = onboarding(
      { provinceCode: '01', communeCode: '00004' },
      ['provinceCode', 'communeCode'],
    );
    const firstProvenance = guessedProvenance.fieldProvenance[0];
    if (!firstProvenance) throw new Error('Expected provenance entry');
    guessedProvenance.fieldProvenance[0] = {
      ...firstProvenance,
      source: 'llm_guess' as never,
    };
    expect(() => assertValidDrafts([guessedProvenance])).toThrow(
      expect.objectContaining({ code: 'INVALID_FIELD_SOURCE' }),
    );
  });

  it('rejects household locations outside the reference catalog and mismatched pairs', async () => {
    const knownPairs: Record<string, true> = {
      '01:00004': true,
      '79:26743': true,
    };
    const exists = async (provinceCode: string, communeCode: string) =>
      knownPairs[`${provinceCode}:${communeCode}`] === true;
    const draft = (provinceCode: string, communeCode: string) =>
      ({
        operation: 'UPDATE',
        entityType: 'HOUSEHOLD_PROFILE',
        targetId: 'household-1',
        payload: {
          intent: 'onboarding_conversation',
          provinceCode,
          communeCode,
        },
        fieldProvenance: [],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      }) satisfies CaptureDraftInput;

    await expect(
      assertValidHouseholdLocations([draft('01', '00004')], exists),
    ).resolves.toBeUndefined();
    for (const [provinceCode, communeCode] of [
      ['99', '00004'],
      ['01', '99999'],
      ['01', '26743'],
    ] as const) {
      await expect(
        assertValidHouseholdLocations(
          [draft(provinceCode, communeCode)],
          exists,
        ),
      ).rejects.toMatchObject({ code: 'LOCATION_NOT_FOUND' });
    }
    await expect(
      assertValidHouseholdLocations([draft('01', 'x')], exists),
    ).rejects.toMatchObject({ code: 'INVALID_LOCATION' });
  });
});
