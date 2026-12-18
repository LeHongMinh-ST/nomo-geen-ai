import { Injectable } from '@nestjs/common';
import type { CarePlanContext } from '../../../shared/context/context-snapshot.js';
import type {
  CarePlanningPort,
  CarePlanningRequest,
  CarePlanningResult,
} from '../domain/care-planning.port.js';

@Injectable()
export class UnavailableCarePlanningAdapter implements CarePlanningPort {
  async proposePlan(_input: CarePlanningRequest): Promise<CarePlanningResult> {
    return { available: false, reason: 'CARE_PLANNING_UNAVAILABLE' };
  }

  async getActivePlanContext(
    _householdId: string,
    _unitIds: string[],
  ): Promise<CarePlanContext> {
    return {
      available: false,
      reason: 'CARE_PLANNING_UNAVAILABLE',
      policyVersion: 'care.not-available.v1',
      activePlan: null,
      upcomingTasks: [],
    };
  }
}
