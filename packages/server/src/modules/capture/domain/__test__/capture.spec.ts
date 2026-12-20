import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { ALLOWED_CAPTURE_INTENTS } from '../capture.types.js';
import { assertTransition, canTransition } from '../capture-state-machine.js';
import {
  assertValidDrafts,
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
});
