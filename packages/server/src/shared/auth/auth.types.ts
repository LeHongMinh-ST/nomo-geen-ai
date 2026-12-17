import type { AccountRole } from '@prisma/client';

export interface AuthenticatedActor {
  accountId: string;
  householdId: string;
  role: AccountRole;
  sessionId: string;
}

export interface JwtPayload {
  sub: string;
  householdId: string;
  role: AccountRole;
  sessionId: string;
}
