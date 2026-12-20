import { Injectable } from '@nestjs/common';
import type { SafetyContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { SafetyDecisionService } from '../application/safety-decision.service.js';
import type {
  SafetyDataCompleteness,
  SafetyDecisionPort,
  SafetyEvaluation,
  SafetyEvaluationQuery,
  SafetyEvidenceRef,
} from '../domain/safety-decision.port.js';
import { REASON } from '../domain/safety-policy.js';

@Injectable()
export class SafetyDecisionAdapter implements SafetyDecisionPort {
  constructor(private readonly safety: SafetyDecisionService) {}

  async evaluatePreHarvest(
    query: SafetyEvaluationQuery,
  ): Promise<SafetyEvaluation> {
    const answer = await this.safety.answerHarvestQuestion(query.householdId, {
      question: query.question,
      unitId: query.unitId,
    });
    const dataCompleteness: SafetyDataCompleteness =
      answer.status === 'GROUNDED'
        ? 'COMPLETE'
        : answer.reasonCodes.includes(REASON.NO_SAFETY_DATA)
          ? 'MISSING'
          : 'PARTIAL';
    const evidenceRefs: SafetyEvidenceRef[] = [];
    for (const ref of answer.evidenceRefs) {
      const type = ref.type;
      const id = ref.id;
      if (
        typeof id === 'string' &&
        (type === 'EVENT_LOG' ||
          type === 'SAFETY_WINDOW' ||
          type === 'SAFETY_CHECK')
      ) {
        evidenceRefs.push({ type, id });
      }
    }
    return {
      available: true,
      verdict: answer.verdict,
      dataCompleteness,
      ...(answer.safeFrom
        ? {
            safeFrom: answer.safeFrom.toISOString(),
            remainingDays: answer.remainingDays ?? 0,
          }
        : {}),
      reasonCodes: answer.reasonCodes,
      evidenceRefs,
      policyVersion: answer.policyVersion,
      message: answer.answerText,
    };
  }

  async getLatestSafetyState(
    householdId: string,
    unitIds: string[],
  ): Promise<SafetyContextSnapshot> {
    const state = await this.safety.getLatestSafetyState(householdId, unitIds);
    return state;
  }
}
