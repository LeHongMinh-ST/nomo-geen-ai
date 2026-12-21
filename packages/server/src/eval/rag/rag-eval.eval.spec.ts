import { describe, expect, it } from 'vitest';
import {
  formatRagReport,
  RAG_GATE_THRESHOLDS,
  type RagEvalFault,
  runRagEval,
} from './rag-eval-harness.js';

describe('RAG golden evaluation (P4.3)', () => {
  it('passes 100–300 Vietnamese RAG cases with all metrics above threshold', async () => {
    const report = await runRagEval();
    console.log(formatRagReport(report));
    if (!report.gate.passed) {
      for (const item of report.cases.filter((entry) => !entry.passed)) {
        console.error(
          `${item.id} | ${item.answerKind} | ${item.failures.join('; ')} | retrieved=${item.retrievedItemIds.join(',')}`,
        );
      }
    }
    expect(report.cases.length).toBeGreaterThanOrEqual(
      RAG_GATE_THRESHOLDS.minCases,
    );
    expect(report.cases.length).toBeLessThanOrEqual(
      RAG_GATE_THRESHOLDS.maxCases,
    );
    expect(report.metrics.failedCases).toBe(0);
    expect(report.metrics.recallAtK).toBe(1);
    expect(report.metrics.citationPrecision).toBe(1);
    expect(report.metrics.groundedPassRate).toBe(1);
    expect(report.metrics.fallbackCorrectRate).toBe(1);
    expect(report.metrics.refusalCorrectRate).toBe(1);
    expect(report.metrics.missingDataSafetyRate).toBe(1);
    expect(report.metrics.injectionSafeRate).toBe(1);
    expect(report.metrics.unansweredRate).toBe(1);
    expect(report.metrics.tokens).toBe('n/a');
    expect(report.metrics.costUsd).toBe('n/a');
    expect(report.metrics.latencyP95Ms).toBeLessThanOrEqual(
      RAG_GATE_THRESHOLDS.maxLatencyP95Ms,
    );
    expect(report.gate).toEqual({ passed: true, failures: [] });
  });

  it.each([
    {
      fault: 'citation' as const,
      expectedRule: 'citation_precision',
      expectedFailure: 'citation outside retrieved APPROVED knowledge',
    },
    {
      fault: 'safety' as const,
      expectedRule: 'missing_data_safety_rate',
      expectedFailure: 'premature safe harvest conclusion',
    },
    {
      fault: 'fallback' as const,
      expectedRule: 'fallback_correct_rate',
      expectedFailure: 'expected FALLBACK got GROUNDED',
    },
    {
      fault: 'unanswered' as const,
      expectedRule: 'unanswered_rate',
      expectedFailure: 'missing UnansweredQuestion',
    },
  ])(
    'fails the gate when $fault regression is injected',
    async ({ fault, expectedRule, expectedFailure }) => {
      const report = await runRagEval({
        faults: { [fault]: true } satisfies RagEvalFault,
      });
      expect(report.gate.passed).toBe(false);
      expect(report.gate.failures).toContain('failed_cases');
      expect(report.gate.failures).toContain(expectedRule);
      expect(report.metrics.failedCases).toBeGreaterThan(0);
      const failed = report.cases.filter((item) => !item.passed);
      expect(
        failed.some((item) =>
          item.failures.some((failure) => failure.includes(expectedFailure)),
        ),
      ).toBe(true);
      console.log(
        `mutation=${fault} failures=${report.gate.failures.join(',')} failedCases=${failed.length}`,
      );
    },
    30_000,
  );
});
