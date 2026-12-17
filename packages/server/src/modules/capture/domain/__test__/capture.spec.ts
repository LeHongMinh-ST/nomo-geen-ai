import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../capture.types.js';
import { assertTransition, canTransition } from '../capture-state-machine.js';
import {
  assertValidDrafts,
  computeMissingRequired,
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
