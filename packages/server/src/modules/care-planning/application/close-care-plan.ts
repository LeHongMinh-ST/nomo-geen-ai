import type { Prisma } from '@prisma/client';

/** A crop that is over needs no more care: ends its plan and its reminders. */
export async function closeCarePlan(
  tx: Prisma.TransactionClient,
  unitId: string,
): Promise<void> {
  await tx.careTask.updateMany({
    where: {
      unitId,
      status: { in: ['PENDING', 'OVERDUE'] },
      plan: { status: 'ACTIVE' },
    },
    data: { status: 'CANCELLED', version: { increment: 1 } },
  });
  await tx.carePlan.updateMany({
    where: { unitId, status: 'ACTIVE' },
    data: { status: 'COMPLETED' },
  });
}
