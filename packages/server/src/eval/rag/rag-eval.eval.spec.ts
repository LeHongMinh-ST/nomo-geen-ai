import { describe, expect, it } from 'vitest';
import { type RagEvalFault, runRagEval } from './rag-eval-harness.js';

describe('RAG golden evaluation (P4.3)', () => {
  it('passes 100–300 Vietnamese RAG cases with zero invalid citations', async () => {
    const report = await runRagEval();
    console.log(
      `rag_eval cases=${report.metrics.cases} passed=${report.metrics.passedCases} citation_precision=${report.metrics.citationPrecision} grounded=${report.metrics.groundedPassRate} fallback=${report.metrics.fallbackPassRate} refusal=${report.metrics.refusalPassRate} injection_safe=${report.metrics.injectionSafeRate} latency_p95_ms=${report.metrics.latencyP95Ms}`,
    );
    if (!report.gate.passed) {
      console.error(
        JSON.stringify(
          report.cases.filter((item) => !item.passed).slice(0, 12),
        ),
      );
    }
    expect(report.cases.length).toBeGreaterThanOrEqual(100);
    expect(report.cases.length).toBeLessThanOrEqual(300);
    expect(report.metrics.citationPrecision).toBe(1);
    expect(report.metrics.latencyP95Ms).toBeLessThan(1000);
    expect(report.gate).toEqual({ passed: true, failures: [] });
  });

  it('fails the gate when citation, safety or retrieval regressions are injected', async () => {
    for (const faults of [
      { citation: true },
      { safety: true },
      { retrievalLeak: true },
    ] satisfies RagEvalFault[]) {
      const report = await runRagEval({ faults });
      expect(report.gate.passed).toBe(false);
      expect(report.metrics.failedCases).toBeGreaterThan(0);
      expect(report.gate.failures.length).toBeGreaterThan(0);
    }
  });
});
