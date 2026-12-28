# Security Policy

CostGuard AI is a personal, self-hosted portfolio project — a single-user AI-token and SaaS-subscription budget tracker. Security reports are welcome and handled on a best-effort basis.

## Supported versions

Only `main` is supported and receives fixes. There are no maintained release branches or backports.

## Reporting a vulnerability

Please **do not open public issues** for security problems. Use GitHub's private vulnerability reporting (**Security → Report a vulnerability** on this repository) or contact the repository owner through the contact details on their GitHub profile (placeholder — add a dedicated security contact before public distribution). Include reproduction steps, impact, and any suggested fix, and never include real secrets, tokens, or production data.

## Security model (implemented controls)

- Passwords are hashed with **argon2id**; session auth is a JWT in an httpOnly `cg_token` cookie (`SameSite=Lax`, `Secure` in production). The Telegram Mini App uses `Authorization: Bearer` with the token held in memory only.
- Telegram Mini App `initData` is validated server-side via HMAC (`@telegram-apps/init-data-node`, expiry check, 8192-char length cap); the bot token never reaches the client.
- State-changing requests pass a global `OriginGuard` and CORS allowlist derived from `PUBLIC_WEB_URL`; Bearer-only clients are accepted when `Origin`/`Referer` are absent.
- Rate limiting uses `@nestjs/throttler` backed by a shared atomic Redis store, with stricter login/register/telegram-auth limits and configurable `trust proxy`.
- Configuration is validated by zod at bootstrap (fail fast); `helmet()` defaults are enabled; graceful shutdown closes DB and Redis clients.
- Provider API keys are encrypted at rest with **AES-256-GCM** (`v1.<iv>.<tag>.<ciphertext>`, random IV per key; `ENCRYPTION_KEY` required in production) and never returned by the API or written to logs.
- Ownership-scoped queries: `userId` always comes from the session, never from the request body; cross-user access returns 404.
- OpenRouter sync is idempotent: `dedupe_hash` + unique index and a `FOR UPDATE` row lock for snapshot deltas (no double counting).
- CSV exports escape spreadsheet formula injection (leading `= + - @`, including after whitespace, prefixed with `'`).
- Public registration is disabled by default in production (`REGISTRATION_ENABLED=false` → 404). `/docs` is disabled in production unless HTTP Basic auth (`SWAGGER_USER`/`SWAGGER_PASSWORD`) is configured.
- `/health` reports database + Redis readiness (503 when either is down). Errors and logs avoid secret material.
- Agent/automation runs under the `opencode.json` permissions policy: secret read/edit denies, default `ask`, explicit denies for network/destructive/remote/interpreter/`gh`/`orca` commands, and a narrowed shell/webfetch allowlist.
- CI runs lint, typecheck, tests, build, stylesheet probe, UI design detection, and a blocking full-history gitleaks secret scan; Dependabot watches npm and GitHub Actions. A blocking prod dependency audit is tracked but not enabled yet (see below).

## Accepted limitations / out of scope

- Single-user personal tool: no public onboarding, no admin panel, no multi-tenant isolation, no roles/permissions.
- No CSRF double-submit token; `SameSite=Lax` cookie + `OriginGuard` + CORS cover the current web flow.
- Logout clears the cookie but does not revoke the JWT before `exp`; a `jti` denylist is deferred (planned on the existing Redis instance).
- Development secrets live in local `.env` only (gitignored); production secrets via AWS SSM Parameter Store / Secrets Manager are planned (items 18–19), not implemented yet.
- Agent runs under the OpenCode permissions policy but is **not** sandboxed yet; editable project files plus allowlisted `pnpm test`/`build`/`qa` remain a theoretical injection path. A per-workspace sandbox/VM recipe is planned.
- Known upstream advisory: `valibot` (transitive via `@telegram-apps/*`, exact-pinned) has a ReDoS advisory; the `initData` length cap mitigates exposure and the blocking audit is deferred until upstream allows a patched version (tracked in `context/progress-tracker.md`).
- No bug bounty and no formal response SLA.

## Planned hardening

See `context/architecture.md` for the planned sections:

- AWS IaC (Terraform + LocalStack) with S3 backups/CSV, secrets from SSM Parameter Store / Secrets Manager via least-privilege roles, and GitHub OIDC deploy (items 18–19).
- Optional JWT `jti` denylist on Redis; optional Redis aggregate cache.
- GraphQL read-BFF (14a) with DataLoader and query depth/complexity limits; queries only, writes/auth/webhooks stay REST.
- Per-workspace agent sandbox/VM for real isolation.
