import { Injectable } from '@nestjs/common';
import type { CarePlanContext } from '../../../shared/context/context-snapshot.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import type {
  CarePlanningPort,
  CarePlanningRequest,
  CarePlanningResult,
} from '../domain/care-planning.port.js';

/**
 * Connects #25's assistant/ContextBuilder port to the real #26 care-planning
 * module. Capture drafts stay drafts until CaptureSession confirm.
 */
@Injectable()
export class CarePlanningAdapter implements CarePlanningPort {
  constructor(private readonly carePlanning: CarePlanningService) {}

  async proposePlan(input: CarePlanningRequest): Promise<CarePlanningResult> {
    const result = await this.carePlanning.proposePlan({
      householdId: input.householdId,
      text: input.text,
      ...(input.speciesLabel ? { speciesLabel: input.speciesLabel } : {}),
      ...(input.unitId ? { unitId: input.unitId } : {}),
    });
    return {
      available: true,
      proposal: {
        summary: result.proposal.summary,
        tasks: result.proposal.tasks.map((task) => ({
          title: task.title,
          ...(task.taskType ? { taskType: task.taskType } : {}),
          ...(task.dueDate ? { dueDate: task.dueDate } : {}),
          ...(task.stage ? { stage: task.stage } : {}),
          ...(task.safetyRequired ? { safetyRequired: true } : {}),
        })),
        ...(result.proposal.templateRef
          ? { templateRef: result.proposal.templateRef }
          : {}),
      },
      ...(result.draft ? { draft: result.draft } : {}),
    };
  }

  async getActivePlanContext(
    householdId: string,
    unitIds: string[],
  ): Promise<CarePlanContext> {
    return this.carePlanning.getActivePlanContext(householdId, unitIds);
  }
}
