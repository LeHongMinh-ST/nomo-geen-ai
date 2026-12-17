export interface OutboxEventInput {
  type: string;
  version?: number;
  aggregateId: string;
  householdId?: string | null;
  payload: Record<string, unknown>;
}

export type OutboxHandler = (event: {
  id: string;
  type: string;
  version: number;
  aggregateId: string;
  householdId: string | null;
  payload: Record<string, unknown>;
}) => Promise<void>;
