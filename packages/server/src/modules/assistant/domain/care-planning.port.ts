import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import type {
  CarePlanContext,
  ContextSnapshot,
} from '../../../shared/context/context-snapshot.js';

export const CARE_PLANNING_PORT = Symbol('CARE_PLANNING_PORT');

export interface CarePlanningRequest {
  householdId: string;
  text: string;
  speciesLabel?: string;
  unitId?: string;
  context: ContextSnapshot;
}

export interface CarePlanningResult {
  available: boolean;
  reason?: string;
  proposal?: {
    summary: string;
    tasks: Array<{
      title: string;
      taskType?: string;
      offsetDays?: number;
      dueDate?: string;
      stage?: string;
      safetyRequired?: boolean;
    }>;
    templateRef?: { templateId: string; version: number };
  };
  /**
   * Optional capture drafts produced by the care-planning module. Persisting
   * them creates a normal CaptureSession proposal that is only committed after
   * POST /capture/sessions/:id/confirm.
   */
  draft?: { drafts: CaptureDraftInput[] };
}

export interface CarePlanningPort {
  proposePlan(input: CarePlanningRequest): Promise<CarePlanningResult>;
  getActivePlanContext(
    householdId: string,
    unitIds: string[],
  ): Promise<CarePlanContext>;
}
