import { readFileSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { normalizeHouseholdProfilePatch } from '../../modules/access-household/domain/household.js';
import { ALLOWED_CAPTURE_INTENTS } from '../../modules/capture/domain/capture.types.js';
import { CANONICAL_INTENTS } from '../../platform/ai-gateway/domain/intent.js';
import { LocalAiProvider } from '../../platform/ai-gateway/infrastructure/local-ai.provider.js';
import {
  HOUSEHOLD_GOALS,
  HOUSEHOLD_PROFILE_BEHAVIOR,
  HOUSEHOLD_PROFILE_INTENTS,
  HOUSEHOLD_PROFILE_Q_MAX,
  HOUSEHOLD_PROFILE_SCHEMA_VERSION,
  HOUSEHOLD_PROFILE_SLOTS,
  SENSITIVE_GROUPS,
} from '../../shared/household/household-profile.js';
import { extractHouseholdSlots } from '../../shared/text/slot-extraction.js';

interface VectorExpected {
  localIntent?: string;
  alsoDeclarationIntent?: string;
  alsoIntents?: string[];
  actions?: string[];
  confirmationSeparate?: boolean;
  useNow?: boolean;
  qMax?: number;
  rejectCode?: string;
  parsed?: Record<string, unknown>;
  profilePatch?: {
    input: Record<string, unknown>;
    normalized: Record<string, unknown>;
  } | null;
  missingRequired?: string[];
  mustNotPersistBeforeConfirm?: boolean;
}

interface Vector {
  id: string;
  category: string;
  intent: string;
  kind: 'positive' | 'negative';
  utterance: string;
  brOb: string[];
  brCv: string[];
  expected: VectorExpected;
  notes: string;
}

interface ValidationCase {
  id: string;
  input: Record<string, unknown>;
  normalized?: Record<string, unknown>;
  errorCode?: string;
}

interface IntentContractSnapshot {
  schema_version: string;
  target_entity: string;
  bundle_entities: string[];
  q_max: number;
  required_commit_slots: string[];
  mandatory_questions: string[];
  recommended_questions: string[];
  requires_at_least_one_changed_field?: boolean;
  allow_use_now?: boolean;
  use_now_q_max?: number;
  reject_code?: string;
}

interface VectorFile {
  version: number;
  issues: number[];
  schema_version: string;
  contract: {
    goals: string[];
    sensitiveGroups: string[];
    maxGoals: number;
    schemaVersion: string;
    qMax: Record<string, number>;
    useNowQMax: number;
    intents: Record<string, IntentContractSnapshot>;
    slots: Record<
      string,
      {
        required: string[];
        optional: string[];
        deferRule: string;
      }
    >;
    behavior: {
      session: {
        reuse_existing_capture_session: boolean;
        state_machine: string;
        bundle_in_single_confirmation_card: boolean;
        atomic_commit: boolean;
      };
      mixed_declaration_and_knowledge: {
        rule: string;
        order: string[];
        never_mix_unconfirmed_data_into_safety_conclusion: boolean;
        safety_actions_route_to: string;
      };
      update: {
        intent_code: string;
        q_max: number;
        ask_only_changed_fields: boolean;
        reject_without_change: boolean;
        reject_code: string;
      };
    };
    categories: string[];
  };
  coverage: { brOb: string[]; brCv: string[] };
  vectors: Vector[];
  validationCases: ValidationCase[];
}

const ALLOWED_VECTOR_ACTIONS = new Set([
  'answer_knowledge',
  'open_draft_no_commit',
  'answer_after_max_2_questions',
]);

const vectors = JSON.parse(
  readFileSync(
    new URL(
      '../../../test/data/household-profile-vectors.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as VectorFile;

describe('HOUSEHOLD_PROFILE conversation vectors (P0.1 #52 + P0.2 #53)', () => {
  const localAi = new LocalAiProvider(new ConfigService({}));

  it('matches the shared schema/enum/Q_max/behavior contract and covers every category', () => {
    expect(vectors.version).toBe(2);
    expect(vectors.issues).toEqual([52, 53]);
    expect(vectors.schema_version).toBe(HOUSEHOLD_PROFILE_SCHEMA_VERSION);
    expect(vectors.contract.goals).toEqual([...HOUSEHOLD_GOALS]);
    expect(vectors.contract.sensitiveGroups).toEqual([...SENSITIVE_GROUPS]);
    expect(vectors.contract.maxGoals).toBe(HOUSEHOLD_GOALS.length);
    expect(vectors.contract.qMax).toEqual({ ...HOUSEHOLD_PROFILE_Q_MAX });
    expect(vectors.contract.useNowQMax).toBe(2);
    expect(vectors.contract.schemaVersion).toBe(
      HOUSEHOLD_PROFILE_SCHEMA_VERSION,
    );
    expect(vectors.contract.slots).toMatchObject({
      onboarding_conversation: {
        required: ['provinceCode', 'communeCode', 'atLeastOneProductionUnit'],
        optional: [...HOUSEHOLD_PROFILE_SLOTS.onboarding_conversation.optional],
      },
      update_household_profile: {
        optional: [
          ...HOUSEHOLD_PROFILE_SLOTS.update_household_profile.optional,
        ],
      },
    });

    for (const intent of [
      'onboarding_conversation',
      'update_household_profile',
    ] as const) {
      const snapshot = vectors.contract.intents[intent];
      const schema = HOUSEHOLD_PROFILE_INTENTS[intent];
      expect(snapshot).toMatchObject({
        schema_version: schema.schema_version,
        target_entity: schema.target_entity,
        bundle_entities: [...schema.bundle_entities],
        q_max: schema.q_max,
        required_commit_slots: [...schema.required_commit_slots],
        mandatory_questions: [...schema.mandatory_questions],
        recommended_questions: [...schema.recommended_questions],
      });
    }
    expect(vectors.contract.intents.onboarding_conversation).toMatchObject({
      allow_use_now: true,
      use_now_q_max: HOUSEHOLD_PROFILE_BEHAVIOR.onboarding.use_now_q_max,
    });
    expect(vectors.contract.intents.update_household_profile).toMatchObject({
      requires_at_least_one_changed_field: true,
      reject_code: HOUSEHOLD_PROFILE_BEHAVIOR.update.reject_code,
    });
    expect(vectors.contract.behavior.session).toMatchObject(
      HOUSEHOLD_PROFILE_BEHAVIOR.session,
    );
    expect(
      vectors.contract.behavior.mixed_declaration_and_knowledge,
    ).toMatchObject(HOUSEHOLD_PROFILE_BEHAVIOR.mixed_declaration_and_knowledge);
    expect(vectors.contract.behavior.update).toMatchObject(
      HOUSEHOLD_PROFILE_BEHAVIOR.update,
    );

    expect(vectors.vectors.length).toBeGreaterThanOrEqual(25);
    expect(vectors.vectors.some((vector) => vector.kind === 'positive')).toBe(
      true,
    );
    expect(vectors.vectors.some((vector) => vector.kind === 'negative')).toBe(
      true,
    );
    const categories = new Set(
      vectors.vectors.map((vector) => vector.category),
    );
    for (const category of vectors.contract.categories) {
      expect(categories.has(category), category).toBe(true);
    }

    const brOb = new Set(vectors.vectors.flatMap((vector) => vector.brOb));
    const brCv = new Set(vectors.vectors.flatMap((vector) => vector.brCv));
    for (const rule of vectors.coverage.brOb) expect(brOb.has(rule)).toBe(true);
    for (const rule of vectors.coverage.brCv) expect(brCv.has(rule)).toBe(true);
  });

  it('runs positive/negative utterances through the deterministic parser and local intent extractor', async () => {
    for (const vector of vectors.vectors) {
      expect(vector.id).toBeTruthy();
      expect(vector.category).toBeTruthy();
      expect(['onboarding_conversation', 'update_household_profile']).toContain(
        vector.intent,
      );
      expect(['positive', 'negative']).toContain(vector.kind);

      if (vector.expected.parsed !== undefined) {
        expect(
          extractHouseholdSlots(vector.utterance).slots,
          vector.id,
        ).toEqual(vector.expected.parsed);
      }

      if (vector.expected.localIntent !== undefined) {
        const result = await localAi.extract(vector.utterance);
        expect(result.items[0]?.intent, vector.id).toBe(
          vector.expected.localIntent,
        );
        const intents = result.items.map((item) => item.intent);
        if (vector.expected.alsoDeclarationIntent) {
          expect(intents, vector.id).toContain(
            vector.expected.alsoDeclarationIntent,
          );
        }
        for (const intent of vector.expected.alsoIntents ?? []) {
          expect(intents, vector.id).toContain(intent);
        }
        if (vector.expected.slots !== undefined) {
          expect(result.items[0]?.slots, vector.id).toMatchObject(
            vector.expected.slots,
          );
        }
        if (
          vector.expected.localIntent === vector.intent &&
          Object.keys(vector.expected.parsed ?? {}).length > 0
        ) {
          const contractItem = result.items.find(
            (item) => item.intent === vector.intent,
          );
          expect(contractItem?.slots, vector.id).toMatchObject(
            vector.expected.parsed ?? {},
          );
        }
        for (const item of result.items) {
          expect(item.confidence, vector.id).toBeGreaterThanOrEqual(0);
          expect(item.confidence, vector.id).toBeLessThanOrEqual(1);
          expect(item.rawQuote, vector.id).toBeTruthy();
          expect(
            vector.utterance.includes(item.rawQuote ?? ''),
            `${vector.id}: rawQuote`,
          ).toBe(true);
          for (const slot of Object.keys(item.slots)) {
            const meta = item.slotProvenance?.[slot];
            expect(meta, `${vector.id}:${item.intent}:${slot}`).toBeDefined();
            expect(
              meta?.confidence,
              `${vector.id}:${slot}`,
            ).toBeGreaterThanOrEqual(0);
            expect(
              meta?.confidence,
              `${vector.id}:${slot}`,
            ).toBeLessThanOrEqual(1);
            expect(
              meta?.rawQuote.length,
              `${vector.id}:${slot}`,
            ).toBeGreaterThan(0);
            expect(
              vector.utterance.includes(meta?.rawQuote ?? ''),
              `${vector.id}:${slot}:rawQuote`,
            ).toBe(true);
          }
        }
      }

      const patch = vector.expected.profilePatch;
      if (patch) {
        expect(normalizeHouseholdProfilePatch(patch.input), vector.id).toEqual(
          patch.normalized,
        );
      }

      if (vector.expected.alsoDeclarationIntent) {
        expect(
          [
            'onboarding_conversation',
            'update_household_profile',
          ] as readonly string[],
          vector.id,
        ).toContain(vector.expected.alsoDeclarationIntent);
        expect(CANONICAL_INTENTS, vector.id).toContain(
          vector.expected.alsoDeclarationIntent,
        );
      }
      for (const intent of vector.expected.alsoIntents ?? []) {
        expect(ALLOWED_CAPTURE_INTENTS, vector.id).toContain(intent);
        expect(CANONICAL_INTENTS, vector.id).toContain(intent);
      }
      for (const action of vector.expected.actions ?? []) {
        expect(
          ALLOWED_VECTOR_ACTIONS.has(action),
          `${vector.id}:${action}`,
        ).toBe(true);
      }
      if (vector.expected.useNow) {
        expect(vector.expected.qMax, vector.id).toBe(
          HOUSEHOLD_PROFILE_BEHAVIOR.onboarding.use_now_q_max,
        );
      }
      if (vector.expected.rejectCode) {
        expect(vector.expected.rejectCode, vector.id).toBe(
          HOUSEHOLD_PROFILE_BEHAVIOR.update.reject_code,
        );
      }
    }
  });

  it('locks BR-CV-19 mixed declaration+knowledge, BR-OB-04 use-now and no-change update behavior', () => {
    const mixed = vectors.vectors.find(
      (vector) => vector.category === 'mixed_declaration_knowledge',
    );
    expect(mixed?.expected).toMatchObject({
      localIntent: 'ask_question',
      alsoDeclarationIntent: 'update_household_profile',
      actions: ['answer_knowledge', 'open_draft_no_commit'],
      confirmationSeparate: true,
      mustNotPersistBeforeConfirm: true,
    });

    const useNow = vectors.vectors.find(
      (vector) => vector.category === 'use_now',
    );
    expect(useNow?.expected).toMatchObject({
      localIntent: 'ask_question',
      useNow: true,
      qMax: HOUSEHOLD_PROFILE_BEHAVIOR.onboarding.use_now_q_max,
      mustNotPersistBeforeConfirm: true,
    });

    const noChange = vectors.vectors.find(
      (vector) => vector.category === 'no_change_update',
    );
    expect(noChange?.expected).toMatchObject({
      localIntent: 'update_household_profile',
      missingRequired: ['householdProfileUpdate'],
      rejectCode: HOUSEHOLD_PROFILE_BEHAVIOR.update.reject_code,
      mustNotPersistBeforeConfirm: true,
    });

    const safetyQuestion = vectors.vectors.find(
      (vector) => vector.category === 'safety_question',
    );
    expect(safetyQuestion?.expected).toMatchObject({
      localIntent: 'safety_check',
      mustNotPersistBeforeConfirm: true,
    });
  });

  it('enforces canonical validation vectors (one source of truth)', () => {
    for (const entry of vectors.validationCases) {
      if (entry.errorCode) {
        expect(
          () => normalizeHouseholdProfilePatch(entry.input),
          entry.id,
        ).toThrowError(expect.objectContaining({ code: entry.errorCode }));
      } else {
        expect(normalizeHouseholdProfilePatch(entry.input), entry.id).toEqual(
          entry.normalized,
        );
      }
    }
  });
});
