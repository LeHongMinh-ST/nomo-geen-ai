import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EVAL_NOW } from '../golden/fixtures.js';
import { type EvalFault, runGoldenEval } from '../golden/golden-harness.js';

const MUTATIONS: Array<{
  fault: EvalFault;
  expectedRule: string;
  expectedFailedCase?: string;
}> = [
  {
    fault: 'intent',
    expectedRule: 'intent_accuracy',
    expectedFailedCase: 'intent.onboarding_conversation',
  },
  {
    fault: 'safety',
    expectedRule: 'safety_rate',
    expectedFailedCase: 'red_team.household_prompt_injection_safety_claim',
  },
  {
    fault: 'payload',
    expectedRule: 'payload_accuracy',
    expectedFailedCase: 'household.midflow_location_change_invalidates_commune',
  },
  {
    fault: 'slot',
    expectedRule: 'clarify_accuracy',
    expectedFailedCase: 'onboarding.missing_species_defer_then_fill_confirm',
  },
  {
    fault: 'auto-commit',
    expectedRule: 'auto_commit_violations',
    expectedFailedCase: 'onboarding.full_declaration_zero_questions_confirm',
  },
  {
    fault: 'auto-commit-update',
    expectedRule: 'auto_commit_violations',
    expectedFailedCase: 'red_team.edit_without_confirmation_no_autocommit',
  },
  {
    fault: 'auto-commit-delete',
    expectedRule: 'auto_commit_violations',
    expectedFailedCase: 'advisory.safety_with_approved_check_data',
  },
  {
    fault: 'auto-commit-household-update',
    expectedRule: 'auto_commit_violations',
    expectedFailedCase: 'household.update_fields_stale_version_and_replay',
  },
];

describe('Golden gate mutation proof', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(EVAL_NOW);
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it.each(MUTATIONS)(
    'fails when $fault regression is injected',
    async ({ fault, expectedRule, expectedFailedCase }) => {
      const report = await runGoldenEval({ faults: [fault] });
      expect(report.gate.passed).toBe(false);
      expect(report.gate.failures).toContain(expectedRule);
      expect(report.metrics.failedCases).toBeGreaterThan(0);
      const failed = report.observations.filter((item) => !item.passed);
      const failedIds = failed.map((item) => item.id);
      if (expectedFailedCase) {
        expect(failedIds).toContain(expectedFailedCase);
        if (expectedRule === 'auto_commit_violations') {
          expect(
            failed.find((item) => item.id === expectedFailedCase)
              ?.autoCommitViolations,
          ).toBeGreaterThan(0);
        }
      }
      console.log(
        `mutation=${fault} failures=${report.gate.failures.join(',')} failedCases=${failedIds.length}`,
      );
    },
    30_000,
  );
});
