import type { PrismaService } from '../../../shared/database/prisma.service.js';
import type { CaptureSessionContext } from '../domain/capture.types.js';

/** Never trust client-sent screen context ids without household ownership. */
export async function sanitizeSessionContext(
  prisma: Pick<PrismaService, 'farm' | 'site'>,
  householdId: string,
  context: CaptureSessionContext,
  units: Array<{ id: string; siteId: string }>,
): Promise<CaptureSessionContext> {
  const cleaned: CaptureSessionContext = { ...context };
  if (cleaned.unitId && !units.some((unit) => unit.id === cleaned.unitId)) {
    delete cleaned.unitId;
  }
  if (cleaned.siteId) {
    const ownedByUnit = units.some((unit) => unit.siteId === cleaned.siteId);
    const owned =
      ownedByUnit ||
      Boolean(
        await prisma.site.findFirst({
          where: {
            id: cleaned.siteId,
            farm: { householdId },
          },
        }),
      );
    if (!owned) delete cleaned.siteId;
  }
  if (cleaned.farmId) {
    const owned = await prisma.farm.findFirst({
      where: { id: cleaned.farmId, householdId },
    });
    if (!owned) delete cleaned.farmId;
  }
  return cleaned;
}
