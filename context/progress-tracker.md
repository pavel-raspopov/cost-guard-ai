# Progress Tracker

Update this file after every completed feature. Any agent reading this should immediately know what is done, what is in progress, and what is next.

---

## Current Status

**Phase:** Phase 1 — Auth + Shell — 02 Auth API **done** ✓ · 03 Web shell **done** ✓ · 04 Telegram Mini App shell **done** ✓ · **Phase 1 signed off** (21-step live checklist, 2026-08-31)
**Last completed:** Pre-Phase-2 security & production baseline (2026-12-21 — cookie/JWT/env/rate-limit/helmet/origin-guard/health/shutdown/alert_events dedupe; see Notes)
**Next / open point:** Phase 2 — 05 Connections · **read "Deferred items & follow-ups" below before planning any phase**

## Deferred items & follow-ups (scheduled — do not lose these)

| # | Item | Target | Source |
|---|------|--------|--------|
| 1 | **Formalize the live-verify harness**: promote the throwaway puppeteer QA script into `scripts/qa/` + `pnpm qa` runner (start servers detached, per-phase assertion suites, console sweep with expected-401 exclusion). First Phase 2 session task. | Phase 2 opener | Session 8 QA sweep |
| 2 | **Settings-time account creation UI** — public register onboarding is out of scope (project-overview); account creation belongs in Settings when it goes live. | Phase 2 (Settings live) | Session 8 (user report: no register UI) |
| 3 | **Placeholder back-link in Mini App** — placeholders link "← Back to overview" to the web dashboard; make it route-aware (back to `/telegram`). | Phase 13 (Mini App live) | Session 8 review |
| 4 | **Bundle budget**: prod initial bundle ~628kB vs 500kB warning — raise budget or code-split. | Phase 15 (Hardening) | Sessions 7–8 builds |
| 5 | **Enable `strictTemplates`** — ✅ done 2026-08-31 (`angularCompilerOptions.strict` in apps/web); keep it ON (rule in AGENTS.md). | done | Session 8 |
| 6 | **Weekly review ritual**: run the task-observer weekly review over `skill-observations/log.md` (13 open observations: redaction layer, stale dist, contract shapes, env gotchas, QA harness patterns) and apply approved improvements to skills/rules. Recurring — every ~7 working days or at phase boundaries. | recurring | task-observer skill |
| 7 | **Async jobs — Redis + BullMQ** (05a, **planned — not implemented**): `USAGE_SYNC_CRON` / `BUDGET_CHECK_CRON` as repeatable BullMQ jobs (cron producer → queue → worker) with retry/backoff, delayed jobs, distributed lock (no double-run across replicas); Redis also shared rate-limit store (+ optional aggregate cache, optional JWT `jti` denylist). Separate commit with problem + why-not-simpler. | Phase 2 (05a) → hardened Phase 4 (12) | Tech plan decision 2026-12-21 |
| 8 | **GraphQL read-BFF** (14a, **planned — not implemented**): queries only at `/api/v1/graphql` gated by `GRAPHQL_ENABLED`, `@nestjs/graphql` code-first, DataLoader for nested lists, query depth/complexity limits, auth via existing JwtAuthGuard/context. Writes, auth, webhooks, Mini App auth stay REST. Separate commit with problem + why-not-simpler. | Phase 5 (14a — after 07/14 real queries) | Tech plan decision 2026-12-21 |
| 9 | **AWS delivery** (18–19, **planned — not implemented**): AWS subset via Terraform — S3 (nightly `pg_dump` backups + CSV export/import), SSM Parameter Store / Secrets Manager (JWT secret, `ENCRYPTION_KEY`, Telegram token — no secrets in `.env` in prod), least-privilege IAM (GitHub OIDC deploy role, EC2 instance profile / ECS task role / IRSA), ECR; LocalStack for local/CI; tflint/checkov in CI; Redis + worker in compose (16) and optional k8s (17). EKS optional/too expensive — default stays cheap EC2/ECS compose or k3s VPS. Separate commit with problem + why-not-simpler. | Phase 6 (16–19) | Tech plan decision 2026-12-21 |

Standing rules already permanent (not deferred): contract tests vs shared zod schemas, live browser verification ladder, `HttpErrorResponse`-shaped error mocks, `strictTemplates` stays on — see `.clinerules` §4 and `AGENTS.md`.

**Rejected (do not re-propose as an improvement):** **RabbitMQ** and **Kafka** — single-user personal tool (hourly cron, hundreds of rows/day), no event-stream/replay/multi-consumer need, BullMQ already covers queue/retry/delayed/distributed lock; Kafka would force an event-sourcing detour. "Consider later only if scale/replay need is proven" — see `context/architecture.md` → "Considered and rejected".

---

## Progress

### Phase 0 — Monorepo Foundation

- [x] 00 Workspace (pnpm + Turborepo; Angular 22 zoneless + Tailwind v4; NestJS 12 ESM; libs/shared zod+money+forecast; oxlint/Prettier/Vitest 4; CI workflow)
- [x] 01 Database up (compose Postgres 17 on :5433; Drizzle schema for 6 tables; first migration; seed; API boots, `/health` ok, Swagger at `/docs`)

### Phase 1 — Auth + Shell

- [x] 02 Auth API
- [x] 03 Web shell
- [x] 04 Telegram Mini App shell
- [x] Pre-Phase-2 security & prod baseline (hardening block, 2026-12-21)

### Phase 2 — Ledger (real data)

- [ ] 05 Connections
- [ ] 05a Async jobs (Redis + BullMQ) — planned (owner decision 2026-12-21; not implemented)
- [ ] 06 Usage aggregation API
- [ ] 07 Dashboard on real data

### Phase 3 — Subscriptions

- [ ] 08 Subscriptions API
- [ ] 09 Subscriptions UI

### Phase 4 — Budgets & Telegram Alerts

- [ ] 10 Budgets API
- [ ] 11 Budgets UI
- [ ] 12 Bot + alert pipeline
- [ ] 13 Mini App live

### Phase 5 — Forecasting + Polish

- [ ] 14 Forecast API + card
- [ ] 14a GraphQL read-BFF (dashboard / Mini App analytics) — planned (owner decision 2026-12-21; not implemented)
- [ ] 15 Hardening

### Phase 6 — Delivery

- [ ] 16 Containers
- [ ] 17 Kubernetes manifests
- [ ] 18 CI/CD + repo finalize
- [ ] 19 AWS IaC (Terraform + LocalStack) — planned (owner decision 2026-12-21; not implemented)

---

## Notes

- 2026-12-21 **Tech plan decision recorded (docs-only — nothing implemented).** Owner-approved additions slotted into existing phases without renumbering: **05a Redis + BullMQ async jobs** (sync/budget-check/alert delivery, retry/backoff, delayed jobs, distributed lock; Redis also rate-limit store + optional aggregate cache / JWT `jti` denylist), **12** alert pipeline hardened as BullMQ jobs (Telegram retry), **14a GraphQL read-BFF** (read-only `/api/v1/graphql`, DataLoader, depth/complexity limits; REST stays for auth/webhooks/writes), **16/17** Redis + worker in compose/k8s, **18** GitHub OIDC → AWS + ECR push/deploy, **19 AWS IaC (Terraform + LocalStack)** — S3 `pg_dump` backups + CSV, SSM/Secrets Manager secrets (no `.env` secrets in prod), least-privilege IAM (instance profile / task role / IRSA), tflint/checkov in CI. EKS optional only (too expensive as default). **RabbitMQ and Kafka rejected** (single-user scale; no event-stream/replay need). Each new tech = separate commit with problem + why-not-simpler; product phases first. Docs: `project-brief.md`, `architecture.md`, `build-plan.md`, `code-standards.md`, `AGENTS.md`, `README.md`.
- 2026-12-21 **Pre-Phase-2 security & production baseline done** (one hardening commit; Phase 2 features untouched). Session cookie `secure: true` in production via shared `sessionCookieOptions`/`sessionCookieClearOptions` (auth + telegram controllers); web login/register response is cookie-only `{ user }` (`userResponseSchema`), `/telegram/auth` keeps `{ user, token }` (`telegramAuthResponseSchema`); registration gate `REGISTRATION_ENABLED` (404 when off, default false in prod); `@nestjs/throttler` global 120/60s + login 5 / register 10 / telegram-auth 10 (env `RATE_LIMIT_*`), Express `trust proxy` from `TRUST_PROXY` (default 1 prod / false dev); zod env validation at bootstrap (`config/env.ts`, JWT_SECRET ≥32 + non-`change-me`, TELEGRAM_BOT_TOKEN required — runtime 500 workaround removed); `/docs` public dev/test, disabled in prod unless `SWAGGER_USER`+`SWAGGER_PASSWORD` (HTTP Basic auth); `helmet()` defaults + global `OriginGuard` (allow `PUBLIC_WEB_URL`/same-origin, Bearer-only when Origin/Referer missing); `app.enableShutdownHooks()` + `DbShutdownService` closes postgres pool; `/health` checks `SELECT 1` → 503 when DB down; `alert_events.period_key` + unique index `(budget_id, threshold_pct, period_key)` migration `0001_premium_pyro.sql`. Docs updated: `.env.example`, `context/architecture.md`. Deferred items unchanged (no Redis, JWT denylist, pino, Docker/k8s in this block).
- 2026-08-28 **Phase 0 complete.** Workspace green end-to-end: `pnpm build` (3/3), `pnpm test` (23 tests), `pnpm typecheck`, `pnpm lint` (0 errors). Docker Postgres 17 up on host port **5433** (5432 was already allocated on this machine). Migration `0000_tough_zuras.sql` applied; seed inserted demo user → 120 usage rows, 3 subscriptions, 1 budget. API smoke: `GET /api/v1/health` ok, `/docs` 200.
- Toolchain gotchas captured in `memory.md`: pnpm 11 `allowBuilds` (renamed from `onlyBuiltDependencies`) for native postinstall scripts; `@telegram-apps/server` → `@telegram-apps/init-data-node`; `@nestjs/swagger` must be `^12` (matches Nest 12); Git-Bash wraps `node` in `winpty` (background servers need `command node …`); money sub-cent formatting = 6 dp.
- 2026-08-31 **04 Telegram Mini App shell done.** API: `apps/api/src/modules/telegram/` — `POST /telegram/auth` (zod `telegramAuthSchema` from shared dto), service validates raw initData server-side with `@telegram-apps/init-data-node` (`validate` expiresIn 86400 + `parse`), upserts telegram-only user by `telegram_user_id`, reuses `AuthService.signSession`; module imports `DbModule`+`AuthModule`. 5 service tests incl. hand-signed initData via `sign()` (test bot token), tampered/expired/no-user → 401. Web: `apps/web/src/app/telegram/` — `telegram-sdk.ts` (`TELEGRAM_SDK` InjectionToken adapter; SDK imported **lazily** via dynamic import — static import of `@telegram-apps/sdk` broke the Angular vitest JIT pipeline), `telegram.service.ts` signal store (`bootstrap()` → initData auth or preview mode w/ `PREVIEW_USER`), `shell.ts` (header + preview banner + sticky bottom nav 3 tabs), `pages/today.ts` hero (TODAY_MOCKS deterministic µUSD), routes `/telegram{/budgets,/settings}` reusing dashboard Placeholder. Tests 76+ green repo-wide (api 32, web 44). Live smoke: hand-signed initData → 200 + httpOnly `cg_token`, re-auth idempotent, tampered → 401. Plan: `docs/superpowers/plans/2026-08-31-telegram-mini-app-shell.md`. Gotchas: `pnpm --filter … exec vitest run` fails for web (JIT compiler) — use `pnpm -C apps/web test` / root `pnpm test`; async `sdk.detect()` needs a microtask flush before `expectOne` in specs; privacy-redaction layer also rewrites **tool display output** (read_files showed `[PHONE]` that was never on disk — verify with boolean probes, not by trusting displayed content).
- 2026-08-31 **Workflow hardening from the bug post-mortem (user request).** Enabled `angularCompilerOptions.strict` in `apps/web/tsconfig.json` (strictTemplates; zero fallout — kills the phase()-class bug at compile time; rule added to AGENTS.md to keep it ON). `verification-before-completion` skill extended with the **verification ladder** (unit → contract → artifact probe → live browser run) as a mandatory gate for user-visible features. `.clinerules` §4 gates updated (build + artifact probes + live puppeteer verification; contract tests vs shared zod schemas; HTTP error mocks use HttpErrorResponse shape). AGENTS.md "Rules That Never Change" extended. Follow-up for Phase 2 session: formalize the puppeteer harness into a committed script (`scripts/qa/`) instead of throwaway probes.
- 2026-08-31 **Full Phase 1 QA sweep executed in a real browser (puppeteer) — 41/41 pass after fixes.** Two more bugs found & fixed: (1) `placeholder.ts` called `phase()` on a string → `TypeError: ctx.phase is not a function` — all six placeholder pages rendered without title/message; fixed (`[title]` uses the string), `dashboard/placeholder.spec.ts` added (routed spec via host outlet). Recommendation logged: enable `strictTemplates` (would catch this class at compile time — deferred, sweep first). (2) LoginPage surfaced generic "Sign-in failed. Try again." instead of the API's "Invalid email or password" — `HttpErrorResponse` is not an `Error` instance; fixed to prefer `err.error?.message` then `Error.message` then fallback; specs now mock the real rejection shape. QA harness notes: `waitForFunction` closures don't cross into page context (assert with args via evaluate loops); Chrome logs expected 401 XHRs as console errors (filter in sweeps). Deferred follow-ups: `strictTemplates` enablement, placeholder back-link (Phase 13), bundle budget (Phase 15).
- 2026-08-31 **FIX (user report): hard refresh logged the user out (cookie intact).** Root cause: `/auth/me` returned the JWT payload shape `{ id, email }` (guard sets `req.user` from claims), but the web client zod-parses it with `authUserSchema` (requires currency/timezone) → parse threw → swallowed by `catchError(() => of(null))` → guard redirected to /login. Fix: `AuthController.me()` resolves the full session user via `AuthService.findById` (401 if missing) and returns the full `authUserSchema` shape; controller spec now asserts the full contract + a deleted-user 401 case. Verified live with puppeteer: login → page.reload() → `GET /auth/me` 200 → stays on `/dashboard`, header email, no console errors. Recorded follow-up: settings-time account creation when Settings goes live in Phase 2 (per project-overview "Out of Scope": no public register onboarding). User's test account `[EMAIL]` / Test1234 registered via API.
- 2026-08-31 **FIX (user report): login button did nothing.** Root cause: `CgButton` hard-coded host `type: 'button'`, overriding the form-submit default — `(submit)` never fired. Fix: `CgButton.type` is now an input (default `'button'`, `[attr.type]`), login button passes `type="submit"`; regression tests added (button type override + clicking the real button in login.spec). Verified end-to-end with a puppeteer probe: register 201 → click Sign in → `POST /auth/login` 200 → lands on `/dashboard` with email in header, zero console errors. Lesson: the spec dispatched a synthetic submit event and so validated the handler, not the feature (observation #9).
- 2026-08-31 **CRITICAL fix — Tailwind pipeline was dead since Session 7** (found via user's browser screenshots): Angular's build ignores `postcss.config.mjs`; the emitted CSS had literal `@tailwind utilities;` and zero utilities, so the whole app rendered unstyled. Fix: `.postcssrc.json` in `apps/web` (official Tailwind v4 Angular setup). New CI guard `pnpm` step runs `.github/scripts/stylesheet-probe.mjs` after build — fails if emitted CSS lacks `.flex`/`.text-ink`/`.bg-bg` or contains raw directives; validated both positive and negative. See skill-observations #7/#8 (gates can't see output-layer failures; prefer script files over inline `node -e` in YAML). User must restart `pnpm dev` to pick up the config change.
- 2026-08-31 **Adversarial feature-review (Phase 0–1) + follow-ups.** All tracker claims re-verified live (health/CORS/auth flow/swagger/telegram 401-on-garbage). Fixed: `SESSION_COOKIE_BASE` extracted to `common/utils/session-cookie.ts` (dedupes auth+telegram controllers); `/telegram/auth` now returns 500 with a clear message when `TELEGRAM_BOT_TOKEN` is configured empty (was misleading 401); telegram upsert is race-safe (unique-violation → re-read winner); **session-transport decision recorded in `architecture.md`** — httpOnly `cg_token` (SameSite=Lax) is primary and requires web+API on one registrable domain in prod; Mini App keeps the auth token in memory only and falls back to `Authorization: Bearer` (`TelegramService.token`/`authHeaders()`, no localStorage). Added `telegram.controller.spec.ts` (e2e, mirrors auth's). `feature-review` skill now runs in adversarial mode by default (verify claims by execution, evidence grades). Tests: api 38, web 44, all green. Deferred: placeholder back-link (Phase 13), bundle budget (Phase 15).
- 2026-12-21 **Task-observer weekly review (interactive).** All 14 OPEN observations → ACTIONED; skills staged under `skill-updates/2026-12-21/` (verification-before-completion, test-driven-development, writing-plans, executing-plans, systematic-debugging, feature-review; `.skill` bundles for multi-file ones) awaiting install; 2 cross-cutting principles added; `context/code-standards.md` updated (Angular spec/error-surface gotchas, workspace dist rebuild). Scheduled review declined (`scheduled-review-decline.txt`). `last-review-date.txt` = 2026-12-21.
- 2026-12-21 **Repo boundary + harness additions.** Dev-process artifacts now gitignored/local-only (`memory.md`, `skill-observations/`, `skill-updates/`, `docs/superpowers/plans/`, `.claude/settings.local.json`, `ai_studio_code.txt`, `.impeccable/*` except `design.json`) and untracked with `git rm --cached` (history kept; files stay on disk). Harness/product stay tracked. Context7 MCP (`opencode.json`, `.mcp.json`) + skills `find-docs`, `security-and-hardening` added; AGENTS.md/.clinerules/remember rule synced (memory never staged).
- Money unit: integer µUSD (micro-dollars); DB `numeric(18,6)`.
- OpenRouter sync: snapshot-delta of `GET /api/v1/key` usage; idempotent via `dedupe_hash`.
- 2026-08-31 **02 Auth API done.** `apps/api/src/modules/auth` (service/controller/module), `common/` (ZodValidationPipe per-route, JwtAuthGuard + `extractToken`, `@CurrentUser`, `types.ts`, `utils/duration.ts`), `db/db.module.ts` (`DB` token, `@Global`). JWT HS256 via `@nestjs/jwt` (no passport), secret `JWT_SECRET`, cookie `cg_token` httpOnly SameSite=Lax + Bearer fallback. Shared DTOs: `authUserSchema`/`authResponseSchema` in `libs/shared/dto.ts`. Tests 58 green repo-wide (api 27), typecheck/lint clean; live smoke: register 201/httpOnly → me 200 → me-no-cookie 401 → dup 409 → bad login 401 → login 200 → logout 200 → /docs 200. Plan: `docs/superpowers/plans/2026-08-31-auth-api.md`. Gotchas: consumers read built `@costguard/shared` dist (rebuild lib before consumer tests); a privacy-redaction layer can rewrite email literals in written files (construct emails at runtime in fixtures).
- 2026-08-31 **03 Web shell done.** Shared primitives in `apps/web/src/app/shared/` (`cg-money/card/button/badge/progress-bar/empty-state/alert-ticker/chart-line/chart-bars`, barrel `index.ts`) — each with Vitest component tests. Pages: landing `/` (`pages/landing.ts`), login `/login` (`pages/login.ts`, zod client-side via `loginSchema`), dashboard shell (`dashboard/layout.ts` sidebar + ticker + user email/sign-out), Overview `/dashboard` (`dashboard/overview.ts` month-vs-budget hero, 30d `cg-chart-line`, top models, subscriptions mini-list) on typed mocks (`dashboard/mocks.ts`, µUSD ints, deterministic series); Usage/Subscriptions/Budgets/Settings → shared `dashboard/placeholder.ts` (route `data.phase`). Auth: `auth/auth.service.ts` signal store (`API_BASE_URL` token default `http://localhost:3000/api/v1`, `withCredentials`, zod-parsed) + `auth/auth.guard.ts` (restores via /me, redirects `/login?returnUrl`). **DESIGN.md** + `.impeccable/design.json` created via impeccable `document` scan mode (cross-linked from AGENTS.md/.clinerules; `ui-tokens.md` stays canonical). Tests 90 green repo-wide (web 34); typecheck/lint/ui:detect clean. Plan: `docs/superpowers/plans/2026-08-31-web-shell.md`. Gotcha: prod initial bundle 621kB > 500kB warning budget (raise budget or code-split at hardening, Phase 15).
