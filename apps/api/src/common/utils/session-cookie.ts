import type { ConfigService } from '@nestjs/config';
import type { CookieOptions } from 'express';
import { parseDurationMs } from './duration.js';

/**
 * Options for the httpOnly session cookie (`cg_token`) — shared by the auth
 * and telegram controllers so both surfaces issue identical cookies.
 * SameSite=Lax relies on the web app and API sharing one registrable domain
 * in production (see context/architecture.md — "Telegram Mini App auth").
 * `secure` is enabled when NODE_ENV=production; dev stays false for localhost HTTP.
 */
export function sessionCookieOptions(config: ConfigService): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: config.get<string>('NODE_ENV') === 'production',
    maxAge: parseDurationMs(config.get<string>('JWT_EXPIRES_IN') ?? '7d'),
  };
}

/** Matching options for `res.clearCookie` on logout (same attributes, no maxAge). */
export function sessionCookieClearOptions(config: ConfigService): CookieOptions {
  const { maxAge: _maxAge, ...options } = sessionCookieOptions(config);
  return options;
}
