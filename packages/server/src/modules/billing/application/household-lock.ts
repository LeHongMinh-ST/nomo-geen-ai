import type { Prisma } from '@prisma/client';
import { notFound } from '../../../shared/errors/domain-error.js';

/** Billing transactions always lock Household before reading subscriptions. */
export async function lockHousehold(
  tx: Prisma.TransactionClient,
  householdId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Household"
    WHERE "id" = ${householdId}::uuid
    FOR UPDATE
  `;
  if (rows.length === 0) {
    throw notFound('HOUSEHOLD_NOT_FOUND', 'Không tìm thấy hộ.');
  }
}
