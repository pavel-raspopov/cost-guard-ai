# Telegram Mini App Shell — Implementation Plan (Phase 1 — 04)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Telegram Mini App shell: `/telegram` routes with Today hero + bottom nav on mock µUSD data, preview-mode banner outside Telegram, and a server-validated `POST /telegram/auth` (initData HMAC → JWT httpOnly cookie).

**Architecture:** New `apps/api/src/modules/telegram/` (controller/service/spec) validates raw initData with `@telegram-apps/init-data-node` (`validate` + `parse`), upserts a user by `users.telegram_user_id`, and reuses `AuthService.signSession` + the `cg_token` cookie pattern from the auth module. New `apps/web/src/app/telegram/` uses an SDK adapter (`TELEGRAM_SDK` InjectionToken) so detection is mockable; `TelegramService` signal store bootstraps initData auth with preview fallback.

**Tech Stack:** NestJS 12 ESM, `@telegram-apps/init-data-node@2.0.10`, Angular 22 zoneless + signals, `@telegram-apps/sdk@3.11.8`, Vitest 4, Tailwind v4 tokens.

## Global Constraints

- Money is integer µUSD; display only via `formatUsd`/`cg-money`; `font-num`/`.num` + `tabular-nums` on all numbers.
- Angular: standalone, zoneless, signals, `@if/@for`; `inject()` DI; OnPush. No zone.js.
- NestJS: ESM, relative imports carry `.js`, zod via `ZodValidationPipe`, Swagger on every endpoint.
- UI: design tokens from `styles.css`/`ui-tokens.md` only — no raw hex; new components get `cg-` prefix, Vitest test, `ui-registry.md` entry.
- DB schema untouched (`users.telegram_user_id` already exists, unique, nullable; `timezone`/`currency` have defaults) — no migration.
- Secrets: `TELEGRAM_BOT_TOKEN` already in `.env.example` (value stays empty). Never commit real tokens.
- Test gotchas in force: construct emails/literals at runtime (observation #1); rebuild `@costguard/shared` before consumer tests if the lib changes (observation #2); ONE commit at the end: `feat(telegram): Mini App shell + initData auth` (observation #3); export domain types next to components (observation #4); mock holder objects mutated per-test, not reassigned providers (observation #5).
- Shared lib is NOT modified (dto.ts already ships `telegramAuthSchema`/`TelegramAuthInput`) — no shared rebuild needed.

## Files

- Create: `apps/api/src/modules/telegram/telegram.service.ts` — `authenticate(rawInitData): Promise<AuthSessionUser>`
- Create: `apps/api/src/modules/telegram/telegram.controller.ts` — `POST /telegram/auth`
- Create: `apps/api/src/modules/telegram/telegram.module.ts`
- Create: `apps/api/src/modules/telegram/telegram.service.spec.ts`
- Modify: `apps/api/src/app.module.ts` — register `TelegramModule`
- Create: `apps/web/src/app/telegram/telegram-sdk.ts` — `TELEGRAM_SDK` token + real adapter
- Create: `apps/web/src/app/telegram/telegram.service.ts` — signal store + `bootstrap()`
- Create: `apps/web/src/app/telegram/mocks.ts` — deterministic µUSD mock data
- Create: `apps/web/src/app/telegram/shell.ts` + spec — banner, header, bottom nav, `<router-outlet/>`
- Create: `apps/web/src/app/telegram/pages/today.ts` + spec — Today hero
- Modify: `apps/web/src/app/app.routes.ts` — `/telegram` children routes (reuse `dashboard/placeholder.ts` for Budgets/Settings)
- Modify: `context/progress-tracker.md`, `context/ui-registry.md`, `memory.md` (wrap-up)

## Task 1 — API: TelegramService.authenticate (TDD)

**Files:** Create `telegram.service.ts`, `telegram.service.spec.ts` (under `apps/api/src/modules/telegram/`).

**Interfaces:**
- Consumes: `DB` token (`db/db.module.js`), `users` (db/schema.js), `parse`+`validate` from `@telegram-apps/init-data-node`, `AuthSessionUser` from `auth/auth.service.js`, `ConfigService`.
- Produces: `TelegramService.authenticate(rawInitData: string): Promise<AuthSessionUser>` — throws `UnauthorizedException` on bad/expired/missing-user initData.

- [ ] **Step 1: Write the failing spec** — db mock mirrors `auth.service.spec.ts` (`makeDb`/`makeDbRow`); BOT_TOKEN test constant; valid initData built with `sign(...)` from `@telegram-apps/init-data-node`. Cases: creates user; returns existing user (no insert); tampered hash → 401; no user in initData → 401; expired auth_date → 401.
- [ ] **Step 2: Run** `pnpm --filter @costguard/api exec vitest run src/modules/telegram` → FAIL (module not found).
- [ ] **Step 3: Implement** `TelegramService` (validate → parse → upsert by telegramUserId → map to session user).
- [ ] **Step 4: Run** again → PASS.

## Task 2 — API: controller + module + wiring

**Files:** Create `telegram.controller.ts`, `telegram.module.ts`; Modify `app.module.ts`.

**Interfaces:**
- Consumes: `TelegramService.authenticate`, `AuthService.signSession`, `AUTH_COOKIE` from `common/guards/jwt-auth.guard.js`, `telegramAuthSchema`/`AuthResponse` from `@costguard/shared`, `ZodValidationPipe`, `parseDurationMs`.
- Produces: `POST /api/v1/telegram/auth` → 200 `{ user, token }` + httpOnly `cg_token` cookie; Swagger tag `telegram`.

- [ ] Controller mirrors `AuthController.login` session block (`res.cookie` with `JWT_EXPIRES_IN` maxAge, `authResponseSchema.parse`). `TelegramModule` imports `DbModule` + `AuthModule` (already exports `JwtModule`+`AuthService`).
- [ ] Run `pnpm --filter @costguard/api exec vitest run` → all api tests green.

## Task 3 — Web: SDK adapter + TelegramService (TDD)

**Files:** Create `telegram-sdk.ts`, `telegram.service.ts`, `telegram.service.spec.ts` (under `apps/web/src/app/telegram/`).

**Interfaces:**
- Produces: `TELEGRAM_SDK` token (`detect(): string | null` — raw initData or null outside Telegram); `TelegramService` with `bootstrap(): Promise<void>`, `user: Signal<AuthUser | null>`, `previewMode: Signal<boolean>`, `status: Signal<'connecting'|'ready'>`; exported `PREVIEW_USER: AuthUser`.
- Consumes: `API_BASE_URL` (auth service token), `telegramAuthSchema`, `authResponseSchema`, `HttpClient` with `withCredentials: true`.

- [ ] **Step 1: Failing spec** — SDK mock via `{ provide: TELEGRAM_SDK, useValue: sdkHolder }` (`sdkHolder.detect = vi.fn()`), HTTP via `provideHttpClientTesting()`. Cases: no initData → preview mode + PREVIEW_USER, no HTTP call; initData + 200 → user set, preview off; initData + error → preview mode.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] SDK adapter (`TelegramSdkReal.detect`): `isTMA()` → `init()` → `retrieveRawInitData() ?? null`, all in try/catch → null.

## Task 4 — Web: mocks + Today page + shell + routes (mock-data-first + component tests)

**Files:** Create `mocks.ts`, `pages/today.ts` (+`today.spec.ts`), `shell.ts` (+`shell.spec.ts`); Modify `app.routes.ts`.

**Interfaces:**
- Produces: `TODAY_MOCKS: TodayMockData` (deterministic µUSD ints: month spend/limit, todaySpend, weekSpend, recent rows); `TelegramShell` (header + preview banner + bottom nav + outlet); `TodayPage` hero.
- Consumes: `CgCard`, `CgMoney`, `CgProgressBar`, `CgBadge` from `shared/index.ts`; `Placeholder` from `dashboard/placeholder.ts`; `TelegramService` (mocked holder in specs).
- Routes: `{ path: 'telegram', component: TelegramShell, children: ['' → TodayPage, 'budgets' → Placeholder(data.phase 'Phase 4'), 'settings' → Placeholder(data.phase 'Phase 2')] }`. No authGuard.
- [ ] Specs: Today renders `$`-formatted today spend + month % + recent rows (assert via `textContent`/classes); Shell shows preview banner when `previewMode` true, hides when false; nav highlights active tab (RouterLinkActive classes).
- [ ] Verify: `pnpm --filter @costguard/web exec vitest run` green.

## Task 5 — Gates + wrap-up

- [ ] `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm ui:detect` — all green.
- [ ] Live smoke: start Postgres + API; curl `POST /api/v1/telegram/auth` with a hand-signed initData (sign script with dev bot token from local .env) → 200 + `Set-Cookie: cg_token`; tampered → 401. Browser: `apps/web` serves `/telegram` with preview banner.
- [ ] Update `context/progress-tracker.md`, `context/ui-registry.md`; `/remember save`.
- [ ] Single commit: `feat(telegram): Mini App shell + initData auth`.

