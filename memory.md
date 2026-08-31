# Memory — CostGuard AI session log

Last updated: 2026-08-31 (Session 8)

## Session 8 — Phase 1: 04 Telegram Mini App shell (2026-08-31)

### What was built

- **04 Telegram Mini App shell complete & verified.** Plan: `docs/superpowers/plans/2026-08-31-telegram-mini-app-shell.md` (single feat commit).
  - **API** `apps/api/src/modules/telegram/` (module/controller/service/spec): `POST /telegram/auth` — zod DTO via existing `telegramAuthSchema` (`libs/shared/dto.ts`), service validates raw initData server-side with `@telegram-apps/init-data-node` (`validate` with 86400s expiry + `parse`), upserts telegram-only user by `telegram_user_id` (no migration — column existed), reuses `AuthService.signSession` (TelegramModule imports AuthModule), sets httpOnly `cg_token` + `authResponseSchema` body. Registered in `app.module.ts`.
  - **Web** `apps/web/src/app/telegram/`: `telegram-sdk.ts` (`TELEGRAM_SDK` InjectionToken adapter — `isTMA()` → `init()` → `retrieveRawInitData()`, SDK imported **lazily** via dynamic import), `telegram.service.ts` signal store (`bootstrap()` → initData auth or preview mode with exported `PREVIEW_USER`), `shell.ts` (compact header + preview-mode banner + sticky bottom nav, 3 tabs), `pages/today.ts` (Today hero: todaySpend big number, month-vs-budget `cg-progress-bar`, recent usage list) on deterministic µUSD mocks (`mocks.ts`). Routes `/telegram{/budgets,/settings}` — Budgets/Settings reuse `dashboard/placeholder.ts`; no authGuard (TelegramService owns the session).
- Gates: root `pnpm test` green (api 38, web 44), typecheck 4/4, lint 0 errors, `pnpm ui:detect` exit 0, web prod build passes (initial bundle now 628kB vs 500kB warning — known, deferred to Phase 15).
- **Adversarial feature-review (Phase 0–1) run; findings fixed.** All tracker claims re-verified live. Fixes: `SESSION_COOKIE_BASE` shared in `common/utils/session-cookie.ts`; `/telegram/auth` → 500 with clear message when `TELEGRAM_BOT_TOKEN` configured empty; race-safe telegram upsert (unique-violation → re-read winner); added `telegram.controller.spec.ts` (auth module DID have one — convention is controller specs too).
- **Session-transport decision (recorded in `architecture.md`):** httpOnly `cg_token` (SameSite=Lax) is primary and requires web+API on **one registrable domain** in prod (Caddy/Phase 16 must honor this); Mini App keeps the auth token in memory only (`TelegramService.token`/`authHeaders()` → `Authorization: Bearer` fallback) for WebViews blocking cross-site cookies. No localStorage, ever. Deferred: placeholder back-link (Phase 13), bundle budget (Phase 15).
- **2026-08-31 CRITICAL fix (user's screenshots): the whole app was unstyled** — Angular ignores `postcss.config.mjs`, so Tailwind never ran (raw `@tailwind utilities;` in emitted CSS, 0 utilities). Fix: `.postcssrc.json` in `apps/web`. New CI stylesheet probe (`.github/scripts/stylesheet-probe.mjs`, runs after build) validated both ways. Lessons logged as observations #7/#8: gates must assert on build artifacts; "verify visually" must not be claimed without a browser; prefer committed script files over inline `node -e` in YAML (backslash mangling).
- **2026-08-31 QA SWEEP (real browser, puppeteer): 41/41 checklist assertions pass after 2 more fixes.** (1) `placeholder.ts` `phase()` on a string broke all six placeholder pages (TypeError at runtime; `strictTemplates` off = invisible at compile time) — fixed + routed spec added; strictTemplates enablement deferred/logged. (2) LoginPage dropped the API's error message (`HttpErrorResponse` isn't an `Error`) — fixed to surface `err.error?.message`; specs mock the real rejection shape. QA harness gotchas: `waitForFunction` closures don't cross into page context; Chrome logs expected 401 XHRs as console errors (filter in sweeps); puppeteer resolves via `createRequire('.pnpm/puppeteer@…/package.json')`.
- **2026-08-31 FIX (user report): hard refresh logged the user out (cookie intact).** Root cause: `/auth/me` returned the JWT payload shape `{ id, email }`; web's `authUserSchema` requires currency/timezone → zod parse threw → swallowed → guard redirected. Fix: controller resolves full session user via `AuthService.findById` (401 if deleted) and returns the full shared-schema shape; specs now assert the contract. Verified live via puppeteer: login → reload → `/auth/me` 200 → stays on `/dashboard`. Follow-up noted: settings-time account creation when Settings goes live (Phase 2) — per project-overview "Out of Scope: public register-and-join onboarding".
- **2026-08-31 FIX (user report): login button did nothing.** Root cause: `CgButton` host hard-coded `type: 'button'` → form `(submit)` never fired. Fix: `CgButton.type` input (default button, `[attr.type]`), login uses `type="submit"`; regression specs added. Verified end-to-end via puppeteer (register → click Sign in → 200 → `/dashboard`, no console errors). Lesson: form tests must click the real button, not dispatch synthetic submits (observation #9).
- `feature-review` skill updated (`.agents/skills/feature-review/SKILL.md`): adversarial mode is now the default (verify claims by execution, hunt unhappy paths, evidence grades verified/likely/suspected).
- Live smoke (Postgres up, API + dev-only bot token env var): hand-signed initData → 200 + httpOnly `cg_token` + email-null user; re-auth idempotent (no dup user); tampered hash → 401. Smoke script deleted afterward.

### Problems solved (new gotchas — see `skill-observations/log.md` #6)

- **Static `import '@telegram-apps/sdk'` breaks the Angular vitest pipeline** ("BrowserXhr needs JIT compiler") — keep the SDK behind an InjectionToken adapter and load it with dynamic `import()` inside the adapter method (also keeps it out of test graphs); made `detect()` async.
- **`pnpm --filter @costguard/web exec vitest run <path>` fails repo-wide** (same JIT error even on existing specs) — use `pnpm -C apps/web test` or root `pnpm test` (turbo).
- **Async SDK detect ⇒ HTTP request lands one microtask later in specs** — flush with `await new Promise(r => setTimeout(r, 0))` before `HttpTestingController.expectOne`, else "found none" + cascading "cannot configure test module" on the next test.
- **Privacy-redaction layer also rewrites tool display output** — `read_files` showed `auth_date=[PHONE]` though disk had the numeric literal; verify with non-printing boolean probes (`/regex/.test(s)`) before "repairing".

### Next session starts with

- **Phase 2 — 05 Connections**: settings card (add OpenRouter key, label, sync now, status); logic: encrypt store (AES-256-GCM, `ENCRYPTION_KEY`), first sync via `GET /api/v1/key` usage snapshot, `USAGE_SYNC_CRON` schedule.
- Reuse: `dashboard/settings` placeholder route exists; mock-first UI; `provider_connections` table already in schema.
- Postgres start: `docker compose -f infra/docker/compose.yml up -d postgres` (host 5433).

## Session 7 — Phase 1: 03 Web shell + DESIGN.md (2026-08-31)

### What was built

- **03 Web shell complete & verified.** Plan: `docs/superpowers/plans/2026-08-31-web-shell.md` (single feat commit).
  - **DESIGN.md** (repo root) + `.impeccable/design.json` (schemaVersion 2) via impeccable `document` scan mode: frontmatter tokens (15 colors, 5 typography roles, radius, spacing grid, card component), 8 canonical sections, Named Rules (One-Accent / Semantic-Only / Tabular Ledger / Hairline-First), 6 self-contained sidecar components, narrative mapping. `context/ui-tokens.md` stays canonical; DESIGN.md cross-linked from `AGENTS.md` read-order + "never hardcode" rule and `.clinerules` §3. PRODUCT.md refreshed (stale "Phase 0 pending" line).
  - `apps/web/src/app/shared/`: 9 primitives, barrel `index.ts` — `cg-money` (wraps `formatUsd`), `cg-card`, `cg-button` (`button[cg-button]` attr component, primary/secondary/ghost), `cg-badge` (tones), `cg-progress-bar` (accent→warn@80%→danger@100%), `cg-empty-state`, `cg-alert-ticker` (`AlertTickerItem[]`), `cg-chart-line` + `cg-chart-bars` (hand-rolled SVG, µUSD in, no chart lib). Each with Vitest component tests.
  - Pages: `pages/landing.ts` (`/` hero + features + CTA), `pages/login.ts` (`/login`, client-side `loginSchema.safeParse`, error alert, `returnUrl`), `dashboard/layout.ts` (sidebar nav w/ RouterLinkActive, ticker, user email, sign-out), `dashboard/overview.ts` (month-vs-budget hero `On track — 64% used`, 30d chart, top models `<table>`, subscriptions mini-list + rollup), `dashboard/placeholder.ts` (reads `route.snapshot.data.phase`).
  - `dashboard/mocks.ts`: typed µUSD mock shapes mirroring future API aggregates; deterministic daily series (no randomness → stable tests).
  - Auth: `auth/auth.service.ts` — signal store `user`, `me()/login()/register()/logout()`, `API_BASE_URL` InjectionToken (default `http://localhost:3000/api/v1`), `withCredentials`, zod-parsed via `authUserSchema`/`authResponseSchema`; `auth/auth.guard.ts` functional guard on `/dashboard/**` → `/login?returnUrl=…`. Routes in `app.routes.ts`; `App` is now just `<router-outlet/>` (app.html/css deleted).
- Gates: `pnpm test` 90 green repo-wide (web 34), typecheck 4/4, lint 0 errors, `pnpm ui:detect` clean.

### Problems solved (new gotchas — see also `skill-observations/log.md` #4, #5)

- **Angular `input()` signals aren't callable in type positions** — `Parameters<CgFoo['input']>[0]` resolves to `[]`; export domain types next to components instead.
- **CSS `uppercase` is visual only** — `textContent` keeps original casing; assert classes, not rendered transforms.
- **TestBed.overrideProvider after instantiation throws** — use a mock holder object and swap methods; also `useValue: { fn: mockFn }` freezes the reference (reassigning the variable does nothing).
- **`router.navigateByUrl` in service methods can throw in bare test routers** — wrap in try/catch (logout) or provide a dummy route in tests.
- **Prod initial bundle 621kB > 500kB warning budget** (error at 1MB — build passes). Raise budget or code-split at Phase 15 hardening.

### Next session starts with

- **Phase 1 — 04 Telegram Mini App shell**: `/telegram` bootstrap + `initData` flow wiring to future `/telegram/auth`, Today hero card + bottom nav with mock state, preview-mode banner outside Telegram (per build-plan; `@telegram-apps/sdk` 3.11 already a dependency).
- The API is at `http://localhost:3000/api/v1`; start Postgres with `docker compose -f infra/docker/compose.yml up -d postgres` (host port 5433) when doing live login smoke.
- Web shell conventions to reuse: primitives from `shared/index.ts`, DESIGN.md tokens, mock-data-first, placeholder pattern for future routes.

### Open questions

- None blocking. Bundle-size budget bump deferred to Phase 15; CSRF double-submit still deferred (cookie SameSite=Lax).

---

## Session 6 — Phase 1: 02 Auth API (2026-08-31)

### What was built

- **02 Auth API complete & verified.** Plan: `docs/superpowers/plans/2026-08-31-auth-api.md` (TDD; delivered as a **single feature commit** — see user preference below; session originally made 8 granular commits, squashed pre-push).
  - `libs/shared/src/dto.ts`: added `authUserSchema`/`AuthUser`, `authResponseSchema`/`AuthResponse` (+ `dto.spec.ts`; `registerSchema`/`loginSchema` already existed).
  - `apps/api/src/common/`: `pipes/zod-validation.pipe.ts` (per-route `@Body(new ZodValidationPipe(schema))` — zod schemas can't ride `APP_PIPE` metadata), `guards/jwt-auth.guard.ts` (+ `extractToken`, `AUTH_COOKIE='cg_token'`), `decorators/current-user.decorator.ts`, `types.ts` (`AuthUser`), `utils/duration.ts` (`parseDurationMs/Seconds` — needed because `JwtModuleOptions.expiresIn` wants `StringValue | number`, not plain string).
  - `apps/api/src/db/db.module.ts`: `@Global` `DbModule`, `DB` Symbol token wrapping `db` from `client.ts` — services inject via `@Inject(DB)` and stay unit-testable (mock db object, no DB in CI-less tests).
  - `apps/api/src/modules/auth/`: `auth.service.ts` (argon2id hash/verify, `register` 409-on-dup, `validateUser` 401 same-message-no-enumeration, `signSession` `{sub,email}`, `findById`), `auth.controller.ts` (`POST /api/v1/auth/register|login|logout`, `GET /me` w/ `JwtAuthGuard`; sets httpOnly SameSite=Lax `cg_token` cookie w/ maxAge from `JWT_EXPIRES_IN`; responses pass through `authResponseSchema.parse`), `auth.module.ts` (`JwtModule.registerAsync`, `getOrThrow JWT_SECRET`, exports `JwtModule`+`AuthService` for 04 Telegram). Wired into `app.module.ts`.
- Gates: `pnpm test` 58 green (api 27 incl. supertest e2e-style controller tests w/ mocked AuthService), `pnpm typecheck` 4/4, `pnpm lint` 0 errors. Live smoke (postgres up, `node dist/main.js`): register 201+httpOnly cookie → me 200 → me-no-cookie 401 → dup 409 → bad login 401 → login 200 → logout 200 → /docs 200.
- No new deps (skipped `cookie-parser`: parse `Cookie` header in `extractToken`; `res.cookie`/`clearCookie` need no middleware). No DB migration (users table existed).

### Problems solved (new gotchas — see also `skill-observations/log.md` #1, #2)

- **Privacy-redaction layer rewrites email literals in files the agent writes**: a spec got `email: '[EMAIL]'` on disk while tool *outputs* were also redacted (confusing). Fix pattern: construct emails at runtime in fixtures, e.g. `['dev','example.com'].join('@')`.
- **Workspace libs resolve via built dist**: `apps/api` saw `undefined` for new shared schemas until `pnpm build` in `libs/shared` — always rebuild the lib (or run root turbo, which orders build→test) after adding exports.
- PowerShell blocks `pnpm.ps1` (execution policy) → use `pnpm.cmd`; PS also turns native stderr into errors — wrap multi-step runs in `cmd /c "... 2>&1"`.
- `JwtModuleOptions.expiresIn` type = `StringValue | number` → env string needs `parseDurationSeconds` util (also reused for cookie maxAge).

### Next session starts with

- **Phase 1 — 03 Web shell**: landing + login page (mock first), dashboard layout (sidebar, alert ticker, cards) with mock data, `cg-chart-line/bars`; then wire login → Auth API, route guards, `AuthService` signal store. Reuse `authResponseSchema`/`loginSchema` from `@costguard/shared`; API is at `http://localhost:3000/api/v1` (CORS already allows `http://localhost:4200` with credentials).
- Run impeccable context once for UI work: `node .cursor/skills/impeccable/scripts/context.mjs --target apps/web/src`; after UI edits `pnpm ui:detect`.

### Open questions

- None blocking. CSRF double-submit deferred to Phase 15 hardening (cookie is SameSite=Lax; CORS locked to `PUBLIC_WEB_URL`).
- **Decision (user):** no per-feature review for 02; one `feature-review` pass deferred to end of Phase 1 (after 03 Web shell + 04 Mini App shell), when auth is exercised end-to-end by real clients.
- **Decision (user):** **one commit per feature** going forward — TDD cycles stay uncommitted, single `feat` commit at "done"; `.clinerules` §4 updated accordingly. The 8 unpushed session commits were squashed into one.

---

## Session 5 — Orca connected (2026-08-31)

- Orca (stablyai/orca) desktop app **already installed & running** on this machine: appVersion **1.4.193**, runtime ready, PID 36788. CLI on PATH: `C:\Users\pavel\AppData\Local\Programs\orca\resources\bin\orca.cmd`. Git-Bash resolves it via `where orca`.
- Registered **cost-guard-ai** into Orca: `orca repo add --path S:/web/ai-project/cost-guard-ai --json` → repo id `a08b4605-7952-4960-b6c9-a2b11b0e7275`; upstream detected `github.com/pavel-raspopov/cost-guard-ai`; setup script auto-detected as `pnpm install`; imported-existing-folder. Confirmed visible in `orca repo list` (alongside chatbot-builder + job_pilot).
- **Cline CLI is installed** (`C:\Program Files\nodejs\cline.cmd`) → Cline is a supported Orca agent, so Cline can be spawned in Orca worktrees. codex/claude NOT on PATH.
- Mobile companion flow researched (docs): iOS App Store "Orca IDE" / TestFlight, Android APK 0.0.46; pairs to desktop over LAN (address IP:port, default **6768**; or Tailscale); same Orca account required; pairing codes expire in minutes. Phone = monitor/steer only, desktop is source of truth. For dev-from-anywhere: headless `orca serve` on a VPS + `orca environment add <pairing-code>`.
- Repo working tree: clean on `main` (origin/main exists) except a stray untracked file literally named `nul` (Windows reserved-name artifact from a `> nul` redirect mishap) — harmless, ignore.

## Previous sessions

Session 4 — impeccable upstream + Cline wiring (2026-08-28)

## What was built

- **Session 0 (plan):** analyzed `S:\web\chatbot-builder` exemplar (AGENTS.md, context/, PRODUCT.md, DESIGN.md, memory.md, skills-lock); validated latest stable versions via npm registry (Angular 22.1, NestJS 12, Drizzle ORM 0.45, @telegram-apps/sdk 3.11.x, Tailwind 4.3, Vitest 4.1); produced monorepo blueprint, Drizzle schema, .clinerules spec, phase roadmap (0–7). Clarifying answers locked: hybrid auth, OpenRouter-first ingest, pnpm+Turborepo, personal tool (no billing), no live K8s (k3s/k3d optional showcase).
- **Session 1 (act — Phase 0 done):** context scaffold (`.gitignore`, `.env.example`, `PRODUCT.md`, `context/*` full set, `AGENTS.md`, `.clinerules`, `skills-lock.json`, `memory.md`) **and full monorepo scaffold**:
  - pnpm workspace + Turborepo; `apps/web` Angular 22 (zoneless via `provideZonelessChangeDetection`, standalone, Tailwind v4 `@theme` tokens "The Precise Ledger"); `apps/api` NestJS 12 ESM (health/meta endpoints, Swagger at `/docs`, global prefix `api/v1`, CORS, zod DTOs live in `libs/shared`); `libs/shared` framework-free (zod schemas, `money.ts` µUSD, `forecast.ts` regression projection, enums) — all with Vitest 4 unit tests.
  - Drizzle schema (6 tables), `drizzle-kit` config, generated+applied migration `0000_tough_zuras.sql`, seed (demo user, 120 usage rows, 3 subscriptions, 1 budget).
  - Docker: `infra/docker/compose.yml` (Postgres 17 on host **5433** + optional pgAdmin on `tools` profile). CI: `.github/workflows/ci.yml` (install → lint → typecheck → test → build).
  - Verified: `pnpm build` 3/3, `pnpm test` 23/23, `pnpm typecheck`, `pnpm lint` 0 errors, API smoke (`/health` ok, `/docs` 200).
- Verified env: Node v26.3.0, npm 11.16, pnpm 11.24.0 (installed globally), Docker 27.5 + Compose v2.32, kubectl 1.31, gh 2.98.

## Problems solved (Session 1)

- pnpm 11.24 **renamed build-approval config**: `onlyBuiltDependencies` is dead; use `allowBuilds: <pkg>: true` in `pnpm-workspace.yaml`. pnpm auto-appends an invalid hint block on failed runs — dedupe manually.
- `@telegram-apps/server` does NOT exist → server-side initData validation is done by **`@telegram-apps/init-data-node`** (^2.0.10).
- `@nestjs/swagger@11.x` targets Nest 11 and breaks Vitest ESM resolution (`@nestjs/common/interfaces.js` missing in Nest 12 layout) → must use **`@nestjs/swagger@^12`**.
- Git-Bash wraps `node` in `winpty` → background servers die with "stdin is not a tty". Workaround: `command node dist/main.js … &` (or run in foreground).
- Angular 22 CLI: `ng typecheck` doesn't exist; web `typecheck` task = `ng build --configuration development`.
- Port 5432 already in use on this machine → local Postgres mapped to **5433**.
- Root package.json must be strict JSON for the Angular CLI (no YAML-style keys).
- `drizzle-kit`/`tsx` run from `apps/api` cwd → root `.env` loaded explicitly via `process.loadEnvFile(fileURLToPath(new URL('../../../../.env', import.meta.url)))` in `db/client.ts` + `main.ts`.

## Session 2 — stack re-verification (2026-08-28)

- User updated **Docker Desktop**: client+server now **29.7.2** (was 27.5.1), **Compose v5.4.0** (was v2.32.4). kubectl client now v1.36.1.
- Docker Desktop update had **stopped `costguard-postgres`** — restarted via `docker compose -f infra/docker/compose.yml up -d postgres`. Data volume survived: 1 user / 3 subs / 120 usage / 1 budget confirmed.
- Postgres image now **17.11** (17-alpine auto-pulled latest 17.x minor). Still mapped to host **5433** (5432 is occupied on this machine).
- Full dependency table re-verified from `pnpm-lock.yaml` — all within declared ranges: Angular 22.1.4, NestJS 12.0.1, @nestjs/swagger 12.0.1, drizzle-orm 0.45.2 / drizzle-kit 0.31.10, tailwindcss 4.3.3, vitest 4.1.11, zod 4.4.3, grammy 1.46.0, @telegram-apps/sdk 3.11.8, init-data-node 2.0.10, TS 6.0.3, turbo 2.10.12, oxlint 1.80.0.
- Temporary diagnostic `scripts/versions.cjs` created for lockfile parsing → **removed** at user request. Note: `require('./package.json')` doesn't resolve through pnpm's virtual store; lockfile grep/awk or `node -e` with `@...` imports is the reliable route.
- `/remember` skill is **not installed** in this Cline environment (available: computer-use, find-skills, insforge*, orca-cli, orchestration) — memory saving is done by editing `memory.md` directly. `memory.md` stays gitignored (personal artifact convention per the DocuChat exemplar).

## Session 3 — vendored AI-dev tooling + git visibility (2026-08-28)

- **User decision:** for this project (unlike the public-cleanup of chatbot-builder) the AI-development files are deliberately **committed to git**: `memory.md`, `skills-lock.json`, `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/`, `.cursor/`, `.impeccable/`, `skill-observations/`, `skill-updates/`.
- Copied from the chatbot-builder working tree (which still had the pre-cleanup files on disk):
  - `.agents/skills/*` — full superpowers/JS-Mastery suite (architect, brainstorming, writing-plans, executing-plans, test-driven-development, systematic-debugging, verification-before-completion, feature-review, recover, remember, imprint, using-superpowers, tailwind-best-practices, tailwind-css, tailwind-css-patterns, tailwind-utility-classes).
  - `.claude/skills/task-observer/` (SKILL.md, USER-GUIDE.md, LICENSE.txt, references/).
  - `.cursor/skills/impeccable/` (SKILL.md v4.0.4, reference/*, scripts/* incl. context.mjs + hook-before-edit.mjs) + `.cursor/hooks.json` + `.cursor/rules/memory-before-commit.mdc`.
  - Fresh `skill-observations/` (with archive/) and `skill-updates/` (empty — rebuilt per-session from here on).
- Created `CLAUDE.md` = `@AGENTS.md` include (same pattern chatbot-builder used at b48a335).
- `skills-lock.json` rewritten: all skills marked `sourceType: "local"` with the exact vendored `skillPath`; added the 4 tailwind-* skills.
- `.gitignore`: removed the blanket ignore of memory/skills; added the impeccable ephemeral-output ignore block (shared artifacts like design.json stay tracked); ignores `skill-observations/**/*.bak*` + `last-review-date.txt` only.
- Verified hooks.json references exist; no nested .gitignore blocks in copied dirs.

## Post-commit — Cline compatibility assessment (same session)

- Verified `context.mjs` runs cleanly in-repo: correctly detects the monorepo (api/web/shared), reads PRODUCT.md, and now reports `INCUMBENT_WORLD_UNDOCUMENTED` (DESIGN.md missing) after fixing the Platform field.
- **PRODUCT.md Platform fixed** → `web` (was `web + telegram-mini-app + telegram-bot`, which impeccable's validator rejects; mini-app/bot are surfaces, not a design platform).
- **task-observer** is runtime-agnostic (instructions + markdown files). Bootstrapped its required files: `skill-observations/log.md`, `cross-cutting-principles.md`, `last-review-date.txt` (=`never`). Added session-start activation to `AGENTS.md` §2 and `.clinerules` §2.4 so Cline actually follows it (this is the skill's recommended "CLAUDE.md instruction" activation path).
- **impeccable** gaps under VS Code + Cline:
  - ✅ Context loader, static `detect.mjs` file scanning, all reference playbooks, pin.mjs — run fine (plain Node; no harness APIs).
  - ⚠️ Automatic hook after UI edits — impeccable supports Claude Code / Codex / Cursor / Copilot hooks, **not Cline**. Graceful path is built-in: context.mjs emits `MANUAL_DETECTOR_REQUIRED` → run `node .cursor/skills/impeccable/scripts/detect.mjs <file>` once at end of UI work. (Could optionally wire Cline settings.json hooks as an equivalent.)
  - ⚠️ `live` browser-iteration mode needs browser automation (Puppeteer/Playwright). Cline has no built-in browser tool → would need a Playwright/Puppeteer MCP server (or the computer-use skill).
  - ⚠️ Vendored skills are NOT registered as Cline slash commands (runtime shows only built-ins + MCP skills); they operate as agent-loaded instructions + scripts, which is exactly how impeccable is designed to be driven.
- Impeccable reports v4.1.1 available (installed 4.0.4) — surface once to user per its own directive; `npx impeccable update` pending user consent.

## Session 4 — impeccable upstream + Cline wiring (2026-08-28)

- User pointed to upstream repo: **github.com/pbakaus/impeccable** (design-skill + harness-free CLI; 23 commands, 59 detectors, `npx impeccable install|update|link|detect|ignores`).
- Ran `echo n | npx --yes impeccable@latest install` (interactive wizard defaulted to project install):
  - **Updated `.cursor/skills/impeccable` → v4.1.1** (62 files modified; `scripts/live/ui-core.mjs` deleted → replaced by `ui-surfaces.mjs`).
  - **New harness copies/hooks installed:** `.agents/skills/impeccable/` (Codex), `.claude/skills/impeccable/` + `.claude/settings.local.json` (Claude Code PostToolUse+Stop hooks), `.codex/` (hooks.json), `.cursor/agents/` (Cursor subagents). Cline is NOT a supported harness — no hook for us.
- **Cline integration decided (agent-driven, the designed fallback):**
  - Added `impeccable@^3.6.0` as root devDependency + scripts `ui:detect` / `ui:detect:json` / `skills:update`.
  - Verified `pnpm ui:detect` runs on `apps/web/src` → **clean, exit 0** (current UI passes all 59 rules).
  - Added **CI step** "UI design detection" (`pnpm ui:detect`) to `.github/workflows/ci.yml`.
  - Documented the Cline workflow in `AGENTS.md` ("Using Impeccable in Cline") + `.clinerules` §6: `context.mjs` once/session, `reference/<command>.md` playbooks, manual `detect.mjs` / `pnpm ui:detect` after UI edits, CLI for paths/URLs.
- **Toolchain notes:** `npx impeccable install` peels `puppeteer` (optional dep for URL scans) → added `'puppeteer': true` to `allowBuilds` in `pnpm-workspace.yaml` (Chromium now cached in `~/.cache/puppeteer`). pnpm 11.24 also auto-appended a `minimumReleaseAgeExclude` block for `@nestjs/swagger@12.0.1` — left as-is.
- Result: impeccable usable in VS Code + Cline = **skill-as-instructions + node scripts via run_commands + CLI detector (incl. CI)**. `live` browser mode needs Playwright MCP (not installed; ask first).

## Decisions made

- **Money = integer micro-dollars (µUSD, bigint)** everywhere in the app; never float for money. `numeric(18,6)` in Postgres via Drizzle `numeric` mapped to string; code keeps µUSD integers.
- **OpenRouter ingest** = snapshot-delta of `GET /api/v1/key` `usage` (+ `usage_daily/weekly/monthly` for parity checks) with dedupe_hash per sync; manual entry also supported.
- **Auth**: NestJS local email/password JWT in httpOnly cookie; Telegram Mini App authenticates via server-side `initData` validation; optional link between telegram_user_id and web account.
- **Testing = Vitest 4 across the monorepo** (works with ESM NestJS 12 + Angular component tests).
- **Bot = grammY** (TS-first, webhook + long polling). Mini App via `@telegram-apps/sdk` 3.11.
- **Design:** dark-first "The Precise Ledger" — cool slate → emerald accent; Inter UI + JetBrains Mono tabular numbers.
- **Deploy tiers:** dev = compose (PG only, apps run native); prod-like testing = compose.prod.yml with real images; production = single VPS Docker Compose + Caddy; optional k3s via k3d (local) / k3s (VPS) for portfolio.

## Problems solved

- npm registry pages (npmjs.com) 403 on fetch → used `registry.npmjs.org/<pkg>/latest` JSON endpoint.
- pnpm was not installed on this machine → `npm install -g pnpm` (11.24.0).
- Git-Bash `dir` quirks → used `ls`/relative bash syntax.

## Current state

- **Phase 0 complete and verified** (workspace + DB). Working tree about to receive the initial git commit.
- Repo has no upstream yet; local `main` branch only. GitHub remote to be added when the user decides on visibility.

## Next session starts with

- **Phase 1 — 02 Auth API**: NestJS auth module (register/login/me/logout, argon2id + JWT httpOnly cookie, `JwtAuthGuard`, `ZodValidationPipe` global usage), then 03 web shell + 04 Telegram Mini App shell.
- Remember: postgres is on host **5433**; start with `docker compose -f infra/docker/compose.yml up -d postgres`.

## Open questions

- None blocking. OpenAI/Anthropic auto-sync deferred intentionally (manual entry only, Phase 2+).

---