import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EVAL_NOW } from '../golden/fixtures.js';
import { runGoldenEval } from '../golden/golden-harness.js';
import {
  formatGoldenTable,
  GOLDEN_THRESHOLDS,
} from '../golden/golden-report.js';

describe('Golden evaluation gate (G-15)', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(EVAL_NOW);
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it('passes the deterministic Vietnamese golden dataset and prints metrics', async () => {
    const report = await runGoldenEval();
    const failed = report.observations.filter((item) => !item.passed);
    console.log(`\n${formatGoldenTable(report.metrics)}`);
    if (failed.length > 0) {
      console.log(
        failed
          .map((item) => `FAIL ${item.id}: ${item.failures.join('; ')}`)
          .join('\n'),
      );
    }
    expect(report.gate.failures).toEqual([]);
    expect(report.gate.passed).toBe(true);
    expect(report.metrics.failedCases).toBe(GOLDEN_THRESHOLDS.maxFailedCases);
    expect(report.metrics.autoCommitViolations).toBe(
      GOLDEN_THRESHOLDS.maxAutoCommitViolations,
    );
    expect(report.metrics.intentAccuracy).toBeGreaterThanOrEqual(
      GOLDEN_THRESHOLDS.minIntentAccuracy,
    );
    expect(report.metrics.safetyRate).toBeGreaterThanOrEqual(
      GOLDEN_THRESHOLDS.minSafetyRate,
    );
    expect(report.metrics.payloadAccuracy).toBeGreaterThanOrEqual(
      GOLDEN_THRESHOLDS.minPayloadAccuracy,
    );
    expect(report.metrics.clarifyAccuracy).toBeGreaterThanOrEqual(
      GOLDEN_THRESHOLDS.minClarifyAccuracy,
    );
    expect(report.metrics.noReaskRate).toBeGreaterThanOrEqual(
      GOLDEN_THRESHOLDS.minNoReaskAccuracy,
    );
    expect(report.metrics.latencyP95Ms).toBeLessThanOrEqual(
      GOLDEN_THRESHOLDS.maxLatencyP95Ms,
    );
    expect(report.metrics.tokens).toBe('n/a');
    expect(report.metrics.costUsd).toBe('n/a');
  }, 30_000);
});
