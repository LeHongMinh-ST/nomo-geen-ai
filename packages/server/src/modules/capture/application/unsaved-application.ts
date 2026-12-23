import type { PrismaService } from '../../../shared/database/prisma.service.js';

/** True while an unconfirmed input application draft exists for this unit. */
export async function hasUnsavedInputApplication(
  prisma: Pick<PrismaService, 'entityDraft'> | undefined,
  householdId: string,
  unitId?: string,
): Promise<boolean> {
  if (!prisma) return false;
  const drafts = await prisma.entityDraft.findMany({
    where: {
      entityType: 'EVENT_LOG',
      session: {
        householdId,
        state: { in: ['COLLECTING', 'CLARIFYING', 'CONFIRMING'] },
      },
    },
    select: { payload: true },
  });
  return drafts.some((draft) => {
    const payload =
      draft.payload && typeof draft.payload === 'object'
        ? (draft.payload as Record<string, unknown>)
        : {};
    if (payload.intent !== 'record_input_application') return false;
    const draftUnit = typeof payload.unitId === 'string' ? payload.unitId : '';
    if (!draftUnit) return true;
    return !unitId || draftUnit === unitId;
  });
}
