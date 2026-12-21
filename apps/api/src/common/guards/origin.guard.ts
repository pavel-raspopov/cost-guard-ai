import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

export const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export interface StateChangingOriginInput {
  method: string;
  origin?: string | undefined;
  referer?: string | undefined;
  authorization?: string | undefined;
  /** Configured PUBLIC_WEB_URL (the web dashboard origin). */
  publicWebUrl?: string | undefined;
  /** Origin of the API request itself (protocol://host) — allows same-origin tooling like /docs. */
  requestOrigin?: string | undefined;
}

/**
 * CSRF defense for cookie-authenticated state-changing requests:
 * - safe methods (GET/HEAD/OPTIONS) always pass;
 * - Origin (or Referer fallback) must match PUBLIC_WEB_URL or the API's own origin;
 * - requests without Origin/Referer pass only when they carry a Bearer token
 *   (Mini App, curl, Swagger).
 */
export function isAllowedStateChangingRequest(input: StateChangingOriginInput): boolean {
  if (!STATE_CHANGING_METHODS.has(input.method.toUpperCase())) return true;
  const hasBearer = Boolean(
    input.authorization?.startsWith('Bearer ') &&
      input.authorization.slice('Bearer '.length).trim(),
  );
  const source = originOf(input.origin) ?? originOf(input.referer);
  if (!source) return hasBearer;
  const allowed = new Set<string>();
  const webOrigin = originOf(input.publicWebUrl);
  if (webOrigin) allowed.add(webOrigin);
  if (input.requestOrigin) allowed.add(input.requestOrigin.toLowerCase());
  return allowed.has(source);
}

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const host = request.get('host');
    const requestOrigin = host ? `${request.protocol}://${host}` : undefined;
    const allowed = isAllowedStateChangingRequest({
      method: request.method,
      origin: request.headers.origin,
      referer: request.headers.referer,
      authorization: request.headers.authorization,
      publicWebUrl: this.config.get<string>('PUBLIC_WEB_URL'),
      requestOrigin,
    });
    if (!allowed) {
      throw new ForbiddenException('Cross-origin request rejected');
    }
    return true;
  }
}
