import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import type { PrismaService } from '../../../shared/database/prisma.service.js';
import type { GuardReason } from '../domain/assistant.types.js';
import type { AssistantTool } from '../domain/assistant-tools.js';

export const PLAN_LIMIT_PER_MINUTE = 20;
export const PLAN_LIMIT_PER_DAY = 400;

export type CallDecision =
  { allow: true } | { allow: false; reason: GuardReason; ask?: 'WHICH_UNIT' };

/**
 * Server-side permission for one tool call. Services below still check
 * `householdId`; this is the second layer. Every account role gets the same
 * tools inside its own household.
 */
export function authorizeCall(
  tool: AssistantTool,
  unit: { id: string } | null,
  household: ContextSnapshot,
  hasDraft = false,
): CallDecision {
  if (tool.needs === 'DRAFT' && !hasDraft) {
    return { allow: false, reason: 'NO_DRAFT' };
  }
  if (tool.needs === 'UNIT') {
    if (!unit) {
      return { allow: false, reason: 'UNKNOWN_UNIT', ask: 'WHICH_UNIT' };
    }
    const active = household.units.some(
      (item) => item.id === unit.id && item.status === 'ACTIVE',
    );
    if (!active) {
      return { allow: false, reason: 'UNKNOWN_UNIT', ask: 'WHICH_UNIT' };
    }
  }
  if (tool.needs === 'PLAN') {
    const hasPlan =
      Boolean(household.carePlan.activePlan) ||
      household.carePlan.upcomingTasks.length > 0;
    if (!hasPlan) {
      return { allow: false, reason: 'NOT_ALLOWED' };
    }
  }
  return { allow: true };
}

/**
 * Household-level planning budget: 20 turns a minute and 400 in 24 hours.
 * A fallback call shares the turn's requestId, so it counts once.
 */
export async function isPlanRateLimited(
  prisma: Pick<PrismaService, 'aiCallLog'>,
  householdId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const minuteAgo = new Date(now.getTime() - 60 * 1000);
  const rows = await prisma.aiCallLog.findMany({
    where: {
      householdId,
      createdAt: { gte: since },
      useCase: { in: ['assistant.plan', 'capture.intent'] },
    },
    select: { requestId: true, createdAt: true },
  });
  const turns = new Map<string, Date>();
  for (const row of rows) {
    const previous = turns.get(row.requestId);
    if (!previous || row.createdAt < previous) {
      turns.set(row.requestId, row.createdAt);
    }
  }
  let day = 0;
  let minute = 0;
  for (const at of turns.values()) {
    day += 1;
    if (at >= minuteAgo) minute += 1;
  }
  return minute >= PLAN_LIMIT_PER_MINUTE || day >= PLAN_LIMIT_PER_DAY;
}
