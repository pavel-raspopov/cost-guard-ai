import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthUser } from '../types.js';

/** Injects the authenticated user (`req.user`) set by {@link JwtAuthGuard}. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    ctx.switchToHttp().getRequest().user,
);
