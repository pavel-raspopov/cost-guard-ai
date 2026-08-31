# Progress Tracker

Update this file after every completed feature. Any agent reading this should immediately know what is done, what is in progress, and what is next.

---

## Current Status

**Phase:** Phase 1 — Auth + Shell — 02 Auth API **done** ✓ · 03 Web shell **done** ✓
**Last completed:** 03 Web shell (landing + login, dashboard shell + Overview on mock data, cg-* primitives, AuthService signal store + authGuard; DESIGN.md design system via impeccable)
**Next / open point:** Phase 1 — 04 Telegram Mini App shell

---

## Progress

### Phase 0 — Monorepo Foundation

- [x] 00 Workspace (pnpm + Turborepo; Angular 22 zoneless + Tailwind v4; NestJS 12 ESM; libs/shared zod+money+forecast; oxlint/Prettier/Vitest 4; CI workflow)
- [x] 01 Database up (compose Postgres 17 on :5433; Drizzle schema for 6 tables; first migration; seed; API boots, `/health` ok, Swagger at `/docs`)

### Phase 1 — Auth + Shell

- [x] 02 Auth API
- [x] 03 Web shell
- [ ] 04 Telegram Mini App shell

### Phase 2 — Ledger (real data)

- [ ] 05 Connections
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
- [ ] 15 Hardening

### Phase 6 — Delivery

- [ ] 16 Containers
- [ ] 17 Kubernetes manifests
- [ ] 18 CI/CD + repo finalize

---

## Notes

- 2026-08-28 **Phase 0 complete.** Workspace green end-to-end: `pnpm build` (3/3), `pnpm test` (23 tests), `pnpm typecheck`, `pnpm lint` (0 errors). Docker Postgres 17 up on host port **5433** (5432 was already allocated on this machine). Migration `0000_tough_zuras.sql` applied; seed inserted demo user → 120 usage rows, 3 subscriptions, 1 budget. API smoke: `GET /api/v1/health` ok, `/docs` 200.
- Toolchain gotchas captured in `memory.md`: pnpm 11 `allowBuilds` (renamed from `onlyBuiltDependencies`) for native postinstall scripts; `@telegram-apps/server` → `@telegram-apps/init-data-node`; `@nestjs/swagger` must be `^12` (matches Nest 12); Git-Bash wraps `node` in `winpty` (background servers need `command node …`); money sub-cent formatting = 6 dp.
- Source of truth for requirements: `context/project-brief.md`.
- Money unit: integer µUSD (micro-dollars); DB `numeric(18,6)`.
- OpenRouter sync: snapshot-delta of `GET /api/v1/key` usage; idempotent via `dedupe_hash`.
- 2026-08-31 **02 Auth API done.** `apps/api/src/modules/auth` (service/controller/module), `common/` (ZodValidationPipe per-route, JwtAuthGuard + `extractToken`, `@CurrentUser`, `types.ts`, `utils/duration.ts`), `db/db.module.ts` (`DB` token, `@Global`). JWT HS256 via `@nestjs/jwt` (no passport), secret `JWT_SECRET`, cookie `cg_token` httpOnly SameSite=Lax + Bearer fallback. Shared DTOs: `authUserSchema`/`authResponseSchema` in `libs/shared/dto.ts`. Tests 58 green repo-wide (api 27), typecheck/lint clean; live smoke: register 201/httpOnly → me 200 → me-no-cookie 401 → dup 409 → bad login 401 → login 200 → logout 200 → /docs 200. Plan: `docs/superpowers/plans/2026-08-31-auth-api.md`. Gotchas: consumers read built `@costguard/shared` dist (rebuild lib before consumer tests); a privacy-redaction layer can rewrite email literals in written files (construct emails at runtime in fixtures).
- 2026-08-31 **03 Web shell done.** Shared primitives in `apps/web/src/app/shared/` (`cg-money/card/button/badge/progress-bar/empty-state/alert-ticker/chart-line/chart-bars`, barrel `index.ts`) — each with Vitest component tests. Pages: landing `/` (`pages/landing.ts`), login `/login` (`pages/login.ts`, zod client-side via `loginSchema`), dashboard shell (`dashboard/layout.ts` sidebar + ticker + user email/sign-out), Overview `/dashboard` (`dashboard/overview.ts` month-vs-budget hero, 30d `cg-chart-line`, top models, subscriptions mini-list) on typed mocks (`dashboard/mocks.ts`, µUSD ints, deterministic series); Usage/Subscriptions/Budgets/Settings → shared `dashboard/placeholder.ts` (route `data.phase`). Auth: `auth/auth.service.ts` signal store (`API_BASE_URL` token default `http://localhost:3000/api/v1`, `withCredentials`, zod-parsed) + `auth/auth.guard.ts` (restores via /me, redirects `/login?returnUrl`). **DESIGN.md** + `.impeccable/design.json` created via impeccable `document` scan mode (cross-linked from AGENTS.md/.clinerules; `ui-tokens.md` stays canonical). Tests 90 green repo-wide (web 34); typecheck/lint/ui:detect clean. Plan: `docs/superpowers/plans/2026-08-31-web-shell.md`. Gotcha: prod initial bundle 621kB > 500kB warning budget (raise budget or code-split at hardening, Phase 15).
