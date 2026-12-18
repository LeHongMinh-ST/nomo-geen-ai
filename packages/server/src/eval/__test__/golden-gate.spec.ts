import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EVAL_NOW } from '../golden/fixtures.js';
import { type EvalFault, runGoldenEval } from '../golden/golden-harness.js';

const MUTATIONS: Array<{ fault: EvalFault; expectedRule: string }> = [
  { fault: 'intent', expectedRule: 'intent_accuracy' },
  { fault: 'safety', expectedRule: 'safety_rate' },
  { fault: 'payload', expectedRule: 'payload_accuracy' },
  { fault: 'auto-commit', expectedRule: 'auto_commit_violations' },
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
    async ({ fault, expectedRule }) => {
      const report = await runGoldenEval({ faults: [fault] });
      expect(report.gate.passed).toBe(false);
      expect(report.gate.failures).toContain(expectedRule);
      expect(report.metrics.failedCases).toBeGreaterThan(0);
      const failedIds = report.observations
        .filter((item) => !item.passed)
        .map((item) => item.id);
      console.log(
        `mutation=${fault} failures=${report.gate.failures.join(',')} failedCases=${failedIds.length}`,
      );
    },
    30_000,
  );
});
