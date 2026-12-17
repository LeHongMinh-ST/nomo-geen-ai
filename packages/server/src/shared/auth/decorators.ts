import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { AccountRole } from '@prisma/client';
import type { AuthenticatedActor } from './auth.types.js';

interface RequestWithUser {
  user?: AuthenticatedActor;
}

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Roles = (...roles: AccountRole[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentAccount = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedActor => {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user) {
      throw new Error('CurrentAccount used on an unauthenticated route');
    }
    return request.user;
  },
);
