# Build Plan

## Core Principle

**Visible before logic.** Every surface is built with mock data first and verified visually; functionality is wired step by step. No invisible backend-only phases. Backend modules that have no UI (sync, alert job) are delivered with tests + a manual "Sync now"/log proof instead.

Mirrors `context/project-brief.md`. Update `progress-tracker.md` after each item.

---

## Phase 0 — Monorepo Foundation

### 00 Workspace

**Logic:** pnpm workspace + Turborepo. `apps/web` (Angular 22 zoneless + Tailwind v4 tokens), `apps/api` (NestJS 12 ESM), `libs/shared` (zod schemas, `money.ts`, `forecast.ts`). oxlint/Prettier, Vitest 4 wired. `pnpm dev` boots both. CI green (lint/typecheck/test).

### 01 Database up

**Logic:** `infra/docker/compose.yml` (Postgres 17). NestJS connects, Drizzle schema (`users`, `provider_connections`, `usage_transactions`, `subscriptions`, `budgets`, `alert_events`) + first migration, seed script with realistic demo data.

---

## Phase 1 — Auth + Shell

### 02 Auth API

**Logic:** register/login/me/logout, argon2id + JWT httpOnly cookie, JwtAuthGuard, zod validation, Swagger.

### 03 Web shell

**UI:** landing + login page (mock), dashboard layout (sidebar, alert ticker, cards) with **mock data**. Charts (cg-chart-line/bars) rendered from mock µUSD arrays.
**Logic:** wire login to Auth API; route guards; `AuthService` signal store.

### 04 Telegram Mini App shell

**UI:** `/telegram` bootstrap + Today hero card + bottom nav (mock state).
**Logic:** `initData` → `/telegram/auth` → JWT; preview-mode banner outside Telegram.

---

## Phase 2 — Ledger (real data)

### 05 Connections

**UI:** settings card (add key, label, sync now, status).
**Logic:** encrypt store; first sync via `GET /api/v1/key` (usage snapshot); schedules `USAGE_SYNC_CRON`.

### 05a Async jobs (Redis + BullMQ) — done 2026-12-23

**Visible before logic:** the "Sync now" button + sync status are already visible from 05; job proof is tests + a manual "Sync now" / log trace.
**Logic:** **Redis 7 + BullMQ 6** implemented: Redis 7 dev service in `infra/docker/compose.yml`, required `REDIS_URL`, and `USAGE_SYNC_CRON` (default `0 * * * *`) registered as a BullMQ 6 Job Scheduler (`usage-sync-cron`) → `usage-sync` queue → `fan-out` + `sync-connection` worker reusing the idempotent `ConnectionsService.sync`, with retry/backoff, delayed retries, `UnrecoverableError` for permanent failures and a Redis distributed lock per connection (no double-run across replicas). Sync stays idempotent via `dedupe_hash`; queue state lives in Redis (no Postgres schema change). Redis also becomes the shared `@nestjs/throttler` rate-limit store (custom Lua `RedisThrottlerStorage`) and `/health` checks DB + Redis. Manual "Sync now" remains synchronous. **05a ships only `usage-sync`:** `budget-check` / `alert-delivery` queues, `BUDGET_CHECK_CRON` and grammY alert-delivery retry land in **12** (hardened there; see 12 below). Separate commit with problem + "why not simpler" + README note.

### 06 Usage aggregation API — done 2026-12-23

**Logic:** `/usage` list + aggregates (day/model/provider), manual create, idempotent sync path, CSV export. Tests for dedupe (re-run safe). Shipped as `GET /usage`, `GET /usage/aggregates`, `POST /usage`, `GET /usage/export.csv` (user-timezone date range, exact µUSD aggregates, CSV formula guard) + `phase2-usage` QA suite; no migration, no new deps.

### 07 Dashboard on real data — done 2026-12-23

**UI:** overview + usage pages switch mock → live aggregates; empty states. Overview shows live month-to-date spend, 30-day chart, top models, "No budget yet" (Phase 4) and Phase 3 subscriptions placeholder; Usage page has 7/30/90-day presets, summary stats, daily bars, provider/model tables, 50/page transactions and CSV export link; table dates render short in the user timezone (`Dec 23`); preset/page loads are sequenced so stale responses and failed reloads cannot desync range, data, and export link.

---

## Phase 3 — Subscriptions

### 08 Subscriptions API — done 2026-12-25

**Logic:** CRUD + monthly rollup (µUSD/mo normalization, active only). Shipped as `GET/POST /subscriptions`, `GET/PATCH/DELETE /subscriptions/:id`, `GET /subscriptions/rollup` (active-only `{ monthlyTotalMicroUsd, activeCount, byCategory }`), shared zod contracts incl. computed `monthlyMicroUsd`, `PATCH` partial with `nextRenewalAt: null` clear, hard-delete 204, user-scoped 404 ownership, per-user case-insensitive unique name (`subscriptions_user_id_name_lower_idx`, migration `0002`; duplicate create/rename → 409 Conflict via `isUniqueViolation` cause-chain check) + `phase3-subscriptions` QA suite; no new deps.

### 09 Subscriptions UI — done 2026-12-25

**UI:** ledger table, add/edit dialog, rollup card (mock first → live). Shipped `/dashboard/subscriptions` (`SubscriptionsPage` + `SubscriptionsService` + `SubscriptionFormDialog`, `cg-dialog` shared primitive): add/edit modal validated by shared schemas with friendly copy and changed-fields-only PATCH (no-op closes), hard-delete confirm, deactivate/activate via PATCH, active-only monthly rollup cards (total, active count, by-category) with local shared-rollup fallback when a post-mutation refresh fails, failed initial load without fake zero data, renewal dates shown as the stored calendar day in any timezone, empty/loading/error states, horizontally scrollable ledger at 375px, centered native dialog (`m-auto`); Overview subscriptions card is independent of usage state/failures (live rollup, placeholder removed); QA `phase3-subscriptions-ui` suite (incl. Escape/backdrop, duplicate 409, forced 500 rollup/load failures, UTC+13 renewal display).

---

## Phase 4 — Budgets & Telegram Alerts

### 10 Budgets API — done 2026-12-25

**Logic:** CRUD + `/budgets/status` (spend vs limit + thresholds per scope/period). Shipped as `GET/POST /budgets`, `GET/PATCH/DELETE /budgets/:id`, `GET /budgets/status` (all user budgets active-first; spend in user timezone: `total` = usage + active subscriptions normalized to period, `provider` = usage for provider, `category` = active subscriptions for category; period keys `YYYY-MM` / ISO `YYYY-Www`; exact BigInt threshold crossings; `status ok|warning|over`; `remainingMicroUsd` may go negative); partial `PATCH` with merged scope/scopeRef validation, `thresholds` sorted unique 1..100 default `[50,80,100]`, hard delete 204 cascading `alert_events`; shared zod contracts + `toPeriodMicroUsd`; `ZodBody` documents input schemas (`io:'input'`); QA `phase4-budgets` suite; no migration, no new deps.

### 11 Budgets UI — done 2026-12-25

**UI:** live `/dashboard/budgets` replacing the placeholder: budget cards with `cg-progress-bar` spend meters, status badge (`On track`/`Warning`/`Over budget`, neutral `Inactive`), spent/limit/pct, remaining or over, period range + period key, next-alert/thresholds, `cg-budget-form` create/edit dialog (shared-schema validation, comma-separated thresholds, scope provider/category selects, changed-fields-only PATCH), Deactivate/Activate via `PATCH { isActive }`, delete confirm `cg-dialog` (FK cascades `alert_events`, local `dropBudget`), independent alert history card (`GET /alerts`, empty state, `overflow-x-auto` table), error/loading/no-fake-data seams. Overview gets a live Budget card (first active budget status + progress + remaining, `No budget yet`/`No active budget` CTAs, independent error + Retry); layout footer `Phase 4 · live data`, ticker still `No alerts` until 12. Read-only `GET /alerts` (shared alert contracts, ownership, newest first, `budgetName` join, limit 1..200 default 50) + QA `phase4-budgets-ui` and alerts checks in `phase4-budgets`.

### 12 Bot + alert pipeline

**Logic (tests first):** budget check job → `alert_events` dedupe → grammY push; `/start`, `/budgets`; webhook + cloudflared dev flow.
**Planned hardening (BullMQ, 05a queue):** budget-check and alert-delivery run as BullMQ jobs with retry/backoff + distributed lock; Telegram `sendMessage` is retried on failure (transient network/rate-limit errors) without duplicating alerts — `alert_events` unique index remains the dedupe source of truth.

### 13 Mini App live

**UI:** Today + Budgets pages → live API; alerts include "Open in Telegram" flow.

---

## Phase 5 — Forecasting + Polish

### 14 Forecast API + card

**Logic:** `libs/shared/forecast.ts` linear regression; `/forecast/overview` wired to dashboard card + Mini App hero ("on pace to exceed on the 22nd").

### 14a GraphQL read-BFF for dashboard / Mini App analytics — PLANNED (owner decision 2026-12-21, not implemented)

**Logic (after 07/14 the queries are real):** `@nestjs/graphql` code-first `/api/v1/graphql`, gated by `GRAPHQL_ENABLED`; **queries only, no mutations**; auth via the existing `JwtAuthGuard` + request context (cookie or Bearer); DataLoader for every nested list resolver (no N+1); query depth + complexity limits; reuses existing services/Drizzle queries; schema tests + contract tests. Writes, auth, webhooks and Mini App auth stay REST. Separate commit with problem + "why not simpler".

### 15 Hardening

**Logic/UI:** error states, loading skeletons, a11y pass, CSV export, README, `.env.example` final, seed demo script.

---

## Phase 6 — Delivery

### 16 Containers

**Logic:** multi-stage `Dockerfile.web` (nginx) + `Dockerfile.api`; `compose.prod.yml` with Caddy; hadolint clean.
**Planned (2026-12-21; dev Redis landed in 05a):** add **Redis** to prod compose and a worker running the same API image in worker mode (dev compose already has Redis 7 from 05a).

### 17 Kubernetes manifests

**Logic:** `/infra/k8s` deployment/service/ingress/configmap/secret + kustomize; validated by kubeconform in CI; optional k3d/k3s deploy doc.
**Planned (optional):** Redis + worker deployment manifests; **IRSA** shown via k3d + Terraform/LocalStack (EKS stays optional/too expensive for the default target).

### 18 CI/CD + repo finalize

**Logic:** CI covers lint→typecheck→test→image build→kubeconform; optional deploy workflow (VPS compose or k3s). Public README, LICENSE, screenshot assets.
**Planned (AWS, 2026-12-21):** **GitHub Actions → AWS via OIDC federation** (`AWS_ROLE_ARN`, no static keys), **ECR** push + deploy on main (EC2/ECS compose or k3s VPS; EKS optional only).

### 19 AWS IaC (Terraform + LocalStack) — PLANNED (owner decision 2026-12-21, not implemented)

**Logic:** Terraform under `infra/terraform/` for the AWS subset — **S3** (nightly `pg_dump` backups + CSV export/import), **SSM Parameter Store / Secrets Manager** (JWT secret, `ENCRYPTION_KEY`, Telegram token — no secrets in `.env` in prod), **IAM roles** least-privilege (GitHub OIDC deploy role; compute instance profile / ECS task role / IRSA), **ECR** repo; **LocalStack** for local/CI emulation of S3/SSM/IAM; CI runs `terraform fmt`/`validate` + **tflint** + **checkov** and LocalStack-backed tests. Cross-reference: `pg_dump` backups live here; pino/observability stays deferred (see architecture Security Notes). Separate commit with problem + "why not simpler".

---

## Phase Checklist (mirrors progress-tracker)

- [x] 00 Workspace
- [x] 01 Database up
- [x] 02 Auth API
- [x] 03 Web shell
- [x] 04 Telegram Mini App shell
- [x] 05 Connections
- [x] 05a Async jobs (Redis + BullMQ) — `usage-sync` done; `budget-check`/`alert-delivery` hardening in 12
- [x] 06 Usage aggregation API
- [x] 07 Dashboard on real data
- [x] 08 Subscriptions API
- [x] 09 Subscriptions UI
- [x] 10 Budgets API
- [x] 11 Budgets UI
- [ ] 12 Bot + alert pipeline
- [ ] 13 Mini App live
- [ ] 14 Forecast API + card
- [ ] 14a GraphQL read-BFF (dashboard / Mini App analytics) — planned
- [ ] 15 Hardening
- [ ] 16 Containers
- [ ] 17 Kubernetes manifests
- [ ] 18 CI/CD + repo finalize
- [ ] 19 AWS IaC (Terraform + LocalStack) — planned
