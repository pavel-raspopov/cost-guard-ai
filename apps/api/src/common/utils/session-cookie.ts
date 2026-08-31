/**
 * Base options for the httpOnly session cookie (`cg_token`) — shared by the
 * auth and telegram controllers so both surfaces issue identical cookies.
 * SameSite=Lax relies on the web app and API sharing one registrable domain
 * in production (see context/architecture.md — "Telegram Mini App auth").
 */
export const SESSION_COOKIE_BASE = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
} as const;
