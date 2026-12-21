import { readFileSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { normalizeHouseholdProfilePatch } from '../../modules/access-household/domain/household.js';
import { LocalAiProvider } from '../../modules/ai-gateway/infrastructure/local-ai.provider.js';
import { householdSlotsFromText } from '../../modules/capture/application/capture-support.js';
import {
  HOUSEHOLD_GOALS,
  HOUSEHOLD_PROFILE_Q_MAX,
  SENSITIVE_GROUPS,
} from '../../shared/household-profile.js';

interface VectorExpected {
  localIntent?: string;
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

interface VectorFile {
  version: number;
  issue: number;
  contract: {
    goals: string[];
    sensitiveGroups: string[];
    maxGoals: number;
    qMax: Record<string, number>;
  };
  coverage: { brOb: string[]; brCv: string[] };
  vectors: Vector[];
  validationCases: ValidationCase[];
}

const vectors = JSON.parse(
  readFileSync(
    new URL(
      '../../../test/data/household-profile-vectors.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as VectorFile;

describe('HOUSEHOLD_PROFILE conversation vectors (P0.1 #52)', () => {
  const localAi = new LocalAiProvider(new ConfigService({}));

  it('matches the shared enum/Q_max contract and covers the locked BR rules', () => {
    expect(vectors.version).toBe(1);
    expect(vectors.issue).toBe(52);
    expect(vectors.contract.goals).toEqual([...HOUSEHOLD_GOALS]);
    expect(vectors.contract.sensitiveGroups).toEqual([...SENSITIVE_GROUPS]);
    expect(vectors.contract.qMax).toEqual({ ...HOUSEHOLD_PROFILE_Q_MAX });
    expect(vectors.vectors.length).toBeGreaterThanOrEqual(12);
    expect(vectors.vectors.some((vector) => vector.kind === 'positive')).toBe(
      true,
    );
    expect(vectors.vectors.some((vector) => vector.kind === 'negative')).toBe(
      true,
    );

    const brOb = new Set(vectors.vectors.flatMap((vector) => vector.brOb));
    const brCv = new Set(vectors.vectors.flatMap((vector) => vector.brCv));
    for (const rule of vectors.coverage.brOb) expect(brOb.has(rule)).toBe(true);
    for (const rule of vectors.coverage.brCv) expect(brCv.has(rule)).toBe(true);
  });

  it('runs positive/negative utterances through the deterministic parser and local intent extractor', async () => {
    for (const vector of vectors.vectors) {
      expect(vector.id).toBeTruthy();
      expect(['onboarding_conversation', 'update_household_profile']).toContain(
        vector.intent,
      );
      expect(['positive', 'negative']).toContain(vector.kind);

      if (vector.expected.parsed !== undefined) {
        expect(householdSlotsFromText(vector.utterance), vector.id).toEqual(
          vector.expected.parsed,
        );
      }

      if (vector.expected.localIntent !== undefined) {
        const result = await localAi.extract(vector.utterance);
        expect(result.items[0]?.intent, vector.id).toBe(
          vector.expected.localIntent,
        );
      }

      const patch = vector.expected.profilePatch;
      if (patch) {
        expect(normalizeHouseholdProfilePatch(patch.input), vector.id).toEqual(
          patch.normalized,
        );
      }
    }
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
