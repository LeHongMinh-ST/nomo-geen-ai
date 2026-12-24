import type { AdminRole } from '@prisma/client';

export interface AuthenticatedAdmin {
  adminId: string;
  sessionId: string;
  role: AdminRole;
  email: string;
  displayName: string;
}

export interface AdminJwtPayload {
  sub: string;
  sessionId: string;
  typ: 'admin';
}

export const ADMIN_SESSION_IDLE_MS = 12 * 60 * 60 * 1000;
export const ADMIN_SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000;
export const ADMIN_REFRESH_REUSE_WINDOW_MS = 10 * 1000;
