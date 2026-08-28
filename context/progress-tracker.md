# Progress Tracker

Update this file after every completed feature. Any agent reading this should immediately know what is done, what is in progress, and what is next.

---

## Current Status

**Phase:** Phase 0 — Monorepo Foundation — **done** ✓
**Last completed:** 01 Database up (schema, migration, seed, API smoke test)
**Next / open point:** Phase 1 — 02 Auth API

---

## Progress

### Phase 0 — Monorepo Foundation

- [x] 00 Workspace (pnpm + Turborepo; Angular 22 zoneless + Tailwind v4; NestJS 12 ESM; libs/shared zod+money+forecast; oxlint/Prettier/Vitest 4; CI workflow)
- [x] 01 Database up (compose Postgres 17 on :5433; Drizzle schema for 6 tables; first migration; seed; API boots, `/health` ok, Swagger at `/docs`)

### Phase 1 — Auth + Shell

- [ ] 02 Auth API
- [ ] 03 Web shell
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
