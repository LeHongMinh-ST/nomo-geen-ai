import { Injectable } from '@nestjs/common';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import type {
  DiagnosisHarvestSafety,
  DiagnosisSafetyQuery,
  DiagnosisSafetyReadPort,
} from '../domain/diagnosis-safety.port.js';

@Injectable()
export class PrismaDiagnosisSafetyAdapter implements DiagnosisSafetyReadPort {
  constructor(private readonly safety: SafetyDecisionService) {}

  async getHarvestSafety(
    query: DiagnosisSafetyQuery,
  ): Promise<DiagnosisHarvestSafety> {
    const status = await this.safety.getStatus(
      { householdId: query.householdId },
      {
        ...(query.unitId ? { unitId: query.unitId } : {}),
        ...(query.siteId ? { siteId: query.siteId } : {}),
      },
    );
    return {
      harvestWindowKnown:
        status.verdict === 'A' && status.dataCompleteness >= 100,
      verdict: status.verdict,
      dataCompleteness: status.dataCompleteness,
      policyVersion: status.policyVersion,
    };
  }
}
