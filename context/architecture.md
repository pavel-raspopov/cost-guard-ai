# Architecture

## Stack (locked)

| Layer       | Tool                                                                                      | Purpose                                                                                                                                                                                                                                                                                 |
| ----------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo    | pnpm workspaces + Turborepo                                                               | Apps, shared lib, pipelined scripts                                                                                                                                                                                                                                                     |
| Web app     | Angular 22 (standalone, signals, **zoneless**)                                            | Dashboard + Telegram Mini App                                                                                                                                                                                                                                                           |
| Styling     | Tailwind CSS v4 `@theme` tokens                                                           | UI (dark-first)                                                                                                                                                                                                                                                                         |
| API         | NestJS 12 (ESM, TypeScript strict)                                                        | REST + WS + bot webhook                                                                                                                                                                                                                                                                 |
| Validation  | zod (in `libs/shared`)                                                                    | DTOs shared by both apps                                                                                                                                                                                                                                                                |
| Database    | PostgreSQL 17 + Drizzle ORM 0.45                                                          | Schema, queries, migrations (`drizzle-kit`)                                                                                                                                                                                                                                             |
| Telegram    | `@telegram-apps/sdk` 3.x (Mini App) + grammY (bot)                                        | Mobile surface + alerts                                                                                                                                                                                                                                                                 |
| Money       | integer µUSD (micro-dollars, bigint)                                                      | One unit across ledger, budgets, forecasts                                                                                                                                                                                                                                              |
| Tests       | Vitest 4                                                                                  | Unit + component + integration                                                                                                                                                                                                                                                          |
| Delivery    | Docker Compose (dev/prod) + k8s manifests + GitHub Actions                                | Local → prod-like → optional k3s                                                                                                                                                                                                                                                        |
| Jobs/Queue  | Redis 7 + BullMQ (implemented 05a; budget-check/alert-delivery hardening in 12)           | `usage-sync` BullMQ 6 Job Scheduler/queue/worker, retry/backoff, delayed retries, distributed lock; Redis also shared rate-limit store and `/health` dependency; budget-check/alert-delivery + Telegram retry land in 12; optional aggregate cache + JWT `jti` denylist remain deferred |
| Analytics   | GraphQL (`@nestjs/graphql` code-first + DataLoader) — **planned** (14a)                   | Read-only BFF for dashboard / Mini App analytics; REST stays for auth, webhooks, Mini App auth, writes                                                                                                                                                                                  |
| Cloud (AWS) | S3, SSM Parameter Store / Secrets Manager, IAM via GitHub OIDC, ECR — **planned** (18–19) | Nightly `pg_dump` backups + CSV export/import, prod secrets, keyless deploy, images                                                                                                                                                                                                     |
| IaC         | Terraform + LocalStack — **planned** (19)                                                 | All AWS infra as code; S3/SSM/IAM emulated locally and in CI                                                                                                                                                                                                                            |

**Planned** rows are owner-approved additions recorded 2026-12-21; they are **not implemented yet** and nothing in the current code depends on them. The Jobs/Queue row is now **implemented for the 05a `usage-sync` slice** (see "Job queue"); budget-check/alert-delivery and the remaining planned rows (GraphQL 14a, AWS 18–19) are still planned. See Flows (Job queue, GraphQL read-BFF, AWS secrets/backups), Delivery Tiers, and "Considered and rejected".

---

## Folder Structure (target)

```
cost-guard-ai/
├── AGENTS.md / .clinerules / PRODUCT.md      # agent + product rules
├── context/                                   # authoritative docs (see read order)
├── apps/
│   ├── web/                                   # Angular 22
│   │   └── src/app/ { dashboard/, telegram/, shared/, shell/ }
│   └── api/                                   # NestJS 12
│       └── src/ {
│           main.ts, app.module.ts,
│           db/ (schema.ts, client.ts, migrations/),
│           modules/ (auth, users, connections, usage, subscriptions,
│                     budgets, alerts, telegram, forecasting,
│                     jobs/, graphql/ [planned 14a]),
│           common/ (guards, interceptors, filter, types) }
├── libs/shared/                               # zod DTOs, enums, money.ts, forecast.ts
├── infra/
│   ├── docker/                                # Dockerfile.web, Dockerfile.api, compose.yml,
│   │                                          #   compose.prod.yml, caddy/Caddyfile
│   ├── k8s/                                   # deployment/, service/, ingress/, configmap.yaml,
│   │                                          #   secret.yaml (SealedSecret-style), kustomization.yaml
│   └── terraform/ [planned 19]                # AWS IaC: S3, SSM/Secrets Manager, IAM/OIDC, ECR; LocalStack
├── .github/workflows/ci.yml                   # lint → typecheck → test → image build → kubeconform
│                                              #   (+ planned: terraform/tflint/checkov + LocalStack)
└── docs/superpowers/plans/                    # dated feature plans
```

---

## Data Model (Drizzle / PostgreSQL)

All ids `uuid` PK default gen_random_uuid(); money as `numeric(18,6)` USD persisted, exposed/computed as integer µUSD in the app layer.

### `users`

| Column                  | Type                   | Notes                             |
| ----------------------- | ---------------------- | --------------------------------- |
| id                      | uuid PK                |                                   |
| email                   | text unique            | null for telegram-only until link |
| password_hash           | text nullable          |                                   |
| telegram_user_id        | bigint unique nullable | linked TG account                 |
| telegram_chat_id        | bigint unique nullable | bot DM channel                    |
| currency                | text default `usd`     |                                   |
| timezone                | text default `UTC`     | forecast/budget periods           |
| created_at / updated_at | timestamptz            |                                   |

### `provider_connections`

| Column              | Type               | Notes                                                                     |
| ------------------- | ------------------ | ------------------------------------------------------------------------- |
| id                  | uuid PK            |                                                                           |
| user_id             | uuid FK → users    |                                                                           |
| provider            | text enum          | `openrouter` \| `openai` \| `anthropic` (only openrouter auto-sync in v1) |
| label               | text               | e.g. "My OpenRouter key"                                                  |
| encrypted_api_key   | text               | AES-256-GCM, server-only                                                  |
| last_snapshot_usage | numeric(18,6) null | last `usage` from `/api/v1/key`                                           |
| last_synced_at      | timestamptz null   |                                                                           |
| is_active           | bool default true  |                                                                           |
| created_at          | timestamptz        |                                                                           |

### `usage_transactions`

| Column                            | Type                 | Notes                           |
| --------------------------------- | -------------------- | ------------------------------- |
| id                                | uuid PK              |                                 |
| user_id                           | uuid FK              | denormalized for query speed    |
| connection_id                     | uuid FK null         | null → manual entry             |
| source                            | text enum            | `api_sync` \| `manual` \| `csv` |
| provider                          | text enum            |                                 |
| model                             | text nullable        |                                 |
| tokens_prompt / tokens_completion | integer default 0    |                                 |
| cost_usd                          | numeric(18,6)        | store USD; app reads as µUSD    |
| occurred_at                       | timestamptz          |                                 |
| note                              | text nullable        | manual entries                  |
| dedupe_hash                       | text unique nullable | `sha256(connection_id           | occurred_at | amount)` for idempotent sync |
| created_at                        | timestamptz          |                                 |

Indexes: `(user_id, occurred_at desc)`, `(connection_id, occurred_at)`.

### `subscriptions`

| Column                  | Type                 | Notes                                        |
| ----------------------- | -------------------- | -------------------------------------------- |
| id                      | uuid PK              |                                              |
| user_id                 | uuid FK              |                                              |
| name                    | text                 | "Cursor Pro"                                 |
| vendor                  | text                 |                                              |
| category                | text enum            | `ai_tool` \| `hosting` \| `saas` \| `other`  |
| price_micro_usd         | bigint               | integer µUSD                                 |
| currency                | text default `usd`   |                                              |
| billing_cycle           | text enum            | `monthly` \| `yearly` \| `weekly` \| `usage` |
| next_renewal_at         | timestamptz nullable |                                              |
| is_active               | bool default true    |                                              |
| created_at / updated_at | timestamptz          |                                              |

Indexes: `(user_id)`, unique `(user_id, lower(name))` — subscription names are unique per user, case-insensitive (`23505` maps to 409 Conflict).

### `budgets`

| Column                  | Type                          | Notes                               |
| ----------------------- | ----------------------------- | ----------------------------------- |
| id                      | uuid PK                       |                                     |
| user_id                 | uuid FK                       |                                     |
| name                    | text                          | "OpenRouter monthly"                |
| scope                   | text enum                     | `total` \| `provider` \| `category` |
| scope_ref               | text nullable                 | provider or category value          |
| period                  | text enum                     | `monthly` \| `weekly`               |
| limit_micro_usd         | bigint                        |                                     |
| thresholds              | integer[] default {50,80,100} | pct at which alerts fire            |
| is_active               | bool default true             |                                     |
| created_at / updated_at | timestamptz                   |                                     |

### `alert_events`

| Column        | Type              | Notes                                                            |
| ------------- | ----------------- | ---------------------------------------------------------------- |
| id            | uuid PK           |                                                                  |
| budget_id     | uuid FK → budgets |                                                                  |
| user_id       | uuid FK           |                                                                  |
| threshold_pct | integer           |                                                                  |
| period_key    | text              | budget period key: `'2026-12'` (monthly) / `'2026-W51'` (weekly) |
| message       | text              |                                                                  |
| delivered_at  | timestamptz       | when the alert was delivered (not part of the dedupe key)        |
| created_at    | timestamptz       |                                                                  |

`period_key` is computed from the budget `period` + the user's `timezone` (monthly `YYYY-MM`, weekly ISO `YYYY-Www`) and stored on insert. Unique index `alert_events_budget_threshold_period_idx` on `(budget_id, threshold_pct, period_key)` — one alert per threshold per budget period; re-runs / restarts never duplicate (the previous full-`delivered_at` index could not dedupe a period). Migration: `drizzle/0001_premium_pyro.sql`.

**Jobs state lives in Redis (BullMQ, implemented 05a) — not in Postgres.** Queue state (waiting/active/delayed/completed/failed, job schedulers, retry counts, locks) is Redis-only. **No database schema change** was needed for the queue; job side effects keep persisting through the existing idempotent Postgres writes (`usage_transactions.dedupe_hash`, `alert_events_budget_threshold_period_idx`).

---

## Money & Forecast Rules

- **µUSD (micro-dollars) integer is the single money unit** in app code; DB persists `numeric(18,6)` USD where source APIs give USD. `libs/shared/money.ts` owns all conversions/formatting; components never format money themselves.
- Conversions: `usdToMicroUsd`, `microUsdToUsd`, `formatUsd` (tabular-nums, e.g. `$1.234567`); budgets format `$100.00`.
- **No float money math** anywhere. Numeric parsing happens only in `libs/shared`.
- Forecasting: `libs/shared/forecast.ts` — `projectSpend(historyByDay[], remainingDays, budget) → { projectedSpend, projectedDelta, exceedDate | null }`. Linear regression over last 30 days; used by dashboard + Mini App + alert job.

---

## Flows

### OpenRouter usage sync

```
cron(SYNC_CRON / manual "Sync now")
  → for each active openrouter connection
  → GET {OPENROUTER_BASE_URL}/key (Authorization: Bearer <decrypted key>)
  → data.usage (USD cumulative)
  → delta = usage − last_snapshot_usage (skip if ≤ 0)
  → if delta > 0: insert usage_transactions(source='api_sync',
      occurred_at=now, dedupe_hash=hash(connection|occurred_at|delta))
  → upsert last_snapshot_usage, last_synced_at
  → budget check (below) runs afterward
```

Idempotent by `dedupe_hash` unique — re-runs, failures, and manual replays never double-count. Unknown models attributed as `model=null`, provider `openrouter`. Inside the transaction, `ConnectionsService.sync` also holds a **stale-fetch guard**: `lastSyncedAt` records the fetch start time, and a fetch that started at or before the stored `lastSyncedAt` (`fetchStartedAt <= lastSyncedAt`) is skipped — overlapping syncs (manual + queued, or duplicate jobs) cannot regress the snapshot or double-count.

**Implemented (05a):** scheduled sync is driven by the BullMQ 6 Job Scheduler `usage-sync-cron` (`USAGE_SYNC_CRON`, default `0 * * * *`) → `usage-sync` queue → `fan-out` job → one `sync-connection` job per active connection → worker with distributed lock + retry/backoff, reusing the exact same idempotent `ConnectionsService.sync` delta logic above. Manual "Sync now" (`POST /connections/:id/sync`) stays **synchronous** — see "Job queue".

### Usage aggregation API (06, implemented)

```
GET  /usage?from&to&provider&model&source&limit&offset   → list (occurred_at desc, total + page)
GET  /usage/aggregates?from&to&provider&model&source     → { range, totals, byDay, byModel, byProvider }
POST /usage                                              → manual entry (source must be 'manual')
GET  /usage/export.csv?from&to&provider&model&source     → text/csv attachment
```

- All `/usage` routes require `JwtAuthGuard`; every query filters by `userId` from the session (`@CurrentUser()`), never from query/body.
- **Range/timezone:** `from`/`to` are `YYYY-MM-DD` calendar dates in the user's `users.timezone` (invalid/missing → `UTC`), converted to UTC bounds by pure helpers (`startOfDayUtc`, DST-safe). Defaults: `to` = today in user timezone, `from` = `to − 29 days` (30 inclusive days). `from > to` or span > 366 days → 400. `model`/`provider`/`source` optional filters.
- **Aggregates:** rows fetched via Drizzle and aggregated in service code using exact integer µUSD (`usdToMicroUsd`/`sumMicroUsd`) — no raw SQL, no float math. `byDay` ascending date; `byModel`/`byProvider` cost desc (deterministic tiebreaks); null model (api_sync rows) grouped separately as `model: null`. No Redis aggregate cache in 06 (deferred).
- **Manual create (`POST /usage`):** body `createUsageEntrySchema` (shared) — `costUsd > 0` required (0 → 400), `source` must be `'manual'` (api_sync/csv → 400), `dedupeHash: null`, `connectionId: null`, tokens 0. Date-only `occurredAt` anchored at `12:00:00.000Z`; omitted → now.
- **CSV export:** columns `occurred_at,provider,model,source,tokens_prompt,tokens_completion,cost_usd,note`, chronological asc, `\r\n` line endings, RFC-4180 quoting + `'` formula-injection prefix for cells starting with `= + - @`, `cost_usd` as exact 6-dp USD; `Content-Disposition: attachment; filename="costguard-usage-<from>-to-<to>.csv"`.
- **Idempotency:** sync dedupe unchanged (`dedupe_hash` unique + `FOR UPDATE` + stale-fetch guard in `ConnectionsService`); manual rows have `dedupeHash=null` so they never collide. QA suite `phase2-usage` proves re-run safety live (unchanged re-sync adds no rows; aggregates/CSV stay exact). No migration / schema change; no new deps.
- **Web consumers (07, implemented):** `/dashboard` Overview reads month-to-date + last-30-day aggregates (`GET /usage/aggregates`); `/dashboard/usage` reads aggregates + paginated transactions (`GET /usage`, 50/page) and links CSV export (`GET /usage/export.csv`). Responses are zod-parsed against the shared schemas with `withCredentials`; date ranges use the user's timezone (fallback UTC).

### Budgets API (10, implemented)

```
GET    /budgets                 → all user budgets (active first: isActive desc, createdAt asc, id asc)
GET    /budgets/status          → { timezone, generatedAt, budgets: BudgetStatus[] } (all budgets, same order)
GET    /budgets/:id             → one owned budget | 404
POST   /budgets                 → create (201) — scope/scopeRef rules, limitUsd > 0, thresholds sorted default [50,80,100]
PATCH  /budgets/:id             → partial update; merged scope/scopeRef validated; switching to total clears scopeRef
DELETE /budgets/:id             → 204 hard delete (alert_events cascade via FK)
```

- Shared DTOs (`libs/shared/src/dto.ts`): `createBudgetSchema`/`updateBudgetSchema` (explicit partial, no create-default leakage, empty patch 400), `budgetSchema` + envelopes, `budgetStatusSchema` + `budgetStatusListResponseSchema`, exported `budgetScopeRefError`; `toPeriodMicroUsd(priceMicroUsd, billingCycle, period)` in `money.ts` (monthly = `toMonthlyMicroUsd`; weekly = `Math.round(monthly * 12 / 52)` per row, then exact integer sum).
- Ownership: every query scopes by `userId` from `@CurrentUser()`; missing/foreign budget → 404 `Budget not found`; responses parsed through shared schemas in the controller.
- Periods: computed in `users.timezone` (fallback UTC) by pure `budgets/budget-period.ts` (`resolveBudgetPeriod`, `isoWeekKey`): monthly key `YYYY-MM`, weekly ISO `YYYY-Www` (Monday start, ISO week-year), UTC bounds via `startOfDayUtc` (DST-safe) — same `period_key` convention as `alert_events` for reuse in item 12.
- Spend (`budgets/budget-status.ts`, exact integer µUSD): `total` = usage_transactions in period + active subscriptions normalized to period (all categories); `provider` = usage only where `provider = scope_ref`; `category` = active subscriptions only where `category = scope_ref` (usage rows have no subscription category). Inactive subscriptions are ignored. `/budgets/status` fetches active subscriptions + usage rows over the union of all budgets' current period bounds in one pair of queries, then evaluates each budget in memory.
- Thresholds/status: crossed iff `spent * 100 >= threshold * limit` (BigInt); `thresholdsCrossed` sorted asc; `nextThresholdPct` smallest uncrossed or null; `pctUsed` is a 2-dp display percentage (not used for threshold math); `remainingMicroUsd = limit - spent` may be negative; `status = over` at 100% of limit, `warning` if any threshold crossed, else `ok`.
- No migration (tables already existed), no new deps. `ZodBody` documents request schemas with `z.toJSONSchema(schema, { io: 'input' })` so transform-bearing schemas (thresholds sort) work in Swagger.
- **Web consumers (11, implemented):** `/dashboard/budgets` (`BudgetsService` GETs `/budgets` + `/budgets/status`; local mutation + best-effort status refresh; `AlertsService` GETs `/alerts`; `BudgetFormDialog` reused `cg-dialog`; delete locally drops cached alert rows) and Overview's live budget card (first active budget from `/budgets/status`, independent loading/error). Layout ticker stays empty until item 12.

### Alerts read API (11, implemented)

```
GET /alerts?limit=   → { alerts: AlertEvent[] } (newest first: deliveredAt desc, createdAt desc, id desc; limit 1..200 default 50)
```

- Shared DTOs (`libs/shared/src/dto.ts`): `alertListQuerySchema` (coerced int limit 1..200 default 50), `alertEventSchema` (`id`, `budgetId`, `budgetName` via join with `budgets`, `thresholdPct`, `periodKey`, `message`, `deliveredAt`, `createdAt`), `alertListResponseSchema`.
- `apps/api/src/modules/alerts/` — `AlertsController` (`GET /alerts`, `JwtAuthGuard`, `ZodValidationPipe` on query, response parsed via shared schema), `AlertsService` (Drizzle select joining `budgets` for `budgetName`, `where alertEvents.userId = user.id`, newest-first order, `limit`), `AlertsModule` registered in `app.module.ts` and exporting `AlertsService` for item 12.
- Read-only: no writes/ack in 11. Item 12 adds the producer (`alert_events` inserts + Telegram delivery); deleting a budget cascades its `alert_events` rows via FK.

### Telegram alert pipeline

```
budget check (cron / post-sync)
  → aggregate spend per budget scope/period from usage_transactions+subscriptions
  → for each threshold ≤ pct: insert alert_events (skip if exists for period+threshold)
  → grammY: sendMessage(chat_id, message + mini-app deep link)
```

**Planned (12):** the budget-check / alert-delivery pipeline moves behind BullMQ (`budget-check` / `alert-delivery` queues, `BUDGET_CHECK_CRON`, grammY `sendMessage` retry) — see "Job queue" below. The idempotency guarantees (`dedupe_hash`, `alert_events` unique index) stay the source of truth; the queue adds retry/backoff and a distributed lock, not new Postgres state.

### Job queue (Redis + BullMQ) — 05a `usage-sync` slice implemented

> 05a (2026-12-23) implements the `usage-sync` slice below. `budget-check` / `alert-delivery` queues, `BUDGET_CHECK_CRON` and Telegram `sendMessage` retry are still **planned for item 12**.

```
Implemented (05a):
BullMQ 6 Job Scheduler `usage-sync-cron` (USAGE_SYNC_CRON, default 0 * * * *)
  → queue('usage-sync')
  → `fan-out` job: ConnectionsService.listActiveSyncTargets()
       → enqueue one `sync-connection` job per active openrouter connection
  → UsageSyncProcessor (same API process; dedicated worker in 16/17)
       ├─ acquire Redis lock per connection (SET NX PX 60s + Lua compare-and-delete release) — skip if held
       ├─ ConnectionsService.sync (FOR UPDATE + stale-fetch timestamp guard + dedupe_hash remain the idempotency source of truth)
       ├─ permanent failure (404/400/422) → UnrecoverableError (no retry)
       └─ transient failure → BullMQ exponential backoff (attempts: 4, 5s) → delayed retry

Planned (item 12):
cron producer (BUDGET_CHECK_CRON)
  → queue('budget-check' | 'alert-delivery')
  → worker with distributed lock (per budget period)
       ├─ idempotent work (alert_events unique index)
       ├─ BullMQ retry with exponential backoff (delayed job)
       └─ alert-delivery: grammY sendMessage retried on Telegram/network failure
```

- **Why:** sync / budget-check / alert delivery must survive restarts, retry transient failures (Telegram/OpenRouter rate limits, network), and — with multiple API replicas — never double-run (distributed lock + idempotent writes).
- **Redis reuse (same instance):** 05a implements the shared `@nestjs/throttler` rate-limit store (`RedisThrottlerStorage`, atomic Lua script — replaces the in-memory store), the distributed lock, and `/health` Redis readiness. Optional aggregate cache and optional JWT `jti` denylist remain deferred thin slices on the same Redis instance.
- **Data:** all queue state in Redis; no Postgres schema change.
- **Not planned:** RabbitMQ / Kafka — see "Considered and rejected".

### GraphQL read-BFF — PLANNED (14a)

> Not implemented yet; recorded as an owner decision 2026-12-21.

```
POST/GET /api/v1/graphql (gated by GRAPHQL_ENABLED, default off)
  → JwtAuthGuard + request context (cookie or Bearer, same as REST)
  → query depth + complexity limits
  → resolvers (queries only — NO mutations)
       → service/repository reuse (same Drizzle queries as REST)
       → DataLoader batches nested lists (usage by day/model/provider, budgets, alerts)
  → typed code-first schema (@nestjs/graphql)
```

- **Scope:** strictly a **read BFF** for dashboard / Mini App analytics; replaced only reads that benefit from one round-trip (overview + forecast + top models + budget status). **Writes, auth, webhooks and Mini App auth stay REST.**
- **N+1:** every nested list resolver uses a per-request DataLoader batch; enforced by tests.
- **Limits:** max query depth + max complexity (reject over-budget queries with a GraphQL error), persisted-query/disabling introspection in prod optional.
- **Introduced in 14a** (after 07/14 the queries are real); until then GraphQL is disabled and REST is the only surface.

### AWS secrets & backups flow — PLANNED (18–19)

> Not implemented yet; recorded as an owner decision 2026-12-21.

```
GitHub Actions ──OIDC (AWS_ROLE_ARN, no static keys)──> AWS IAM deploy role
  → build image → push to ECR → deploy compute (EC2/ECS)

App runtime on AWS (EC2 instance profile / ECS task role / IRSA on k8s)
  → read secrets at boot: SSM Parameter Store (or Secrets Manager) under SECRETS_PREFIX
       (JWT_SECRET, ENCRYPTION_KEY, TELEGRAM_BOT_TOKEN) — no secrets in .env in prod
  → nightly pg_dump → S3 bucket (BACKUP_BUCKET / S3_BUCKET)
  → CSV export / import → S3 (signed upload/download or API proxy)
```

- **Least privilege:** the compute role may only `ssm:GetParametersByPath` on the app prefix (+ Secrets Manager get on the app secret) and `s3:PutObject`/`GetObject` on the bucket prefixes; the CI deploy role may only push ECR images and trigger deploy.
- **Local/CI:** LocalStack emulates S3 / SSM / IAM for tests and `terraform` plans; production uses real AWS.
- **Default target stays cheap** (EC2/ECS compose or k3s on VPS). EKS is optional/portfolio only — too expensive as a default; IRSA is demonstrated via k3d + Terraform/LocalStack.

### Telegram Mini App auth

```
Mini App: initTelegramWebApp() → init({ credentials })
  → api sends initData over HTTPS to POST /telegram/auth
  → api validates HMAC-SHA256 with TELEGRAM_BOT_TOKEN (initData verification algorithm)
  → upsert users by telegram_user_id (or link if session user logged in)
  → set httpOnly cookie + respond { user, token } (token only for Mini App memory)
```

**Session transport decision (2026-08-31 review):** the httpOnly `cg_token` cookie is the primary transport and requires web + API on **one registrable domain** in production (`SameSite=Lax` is same-site across subdomains; dev `localhost:4200 → localhost:3000` qualifies). Defense in depth for Telegram WebViews that block cross-site cookies: the Mini App keeps the `/telegram/auth` response token **in memory only** (never persisted) and sends `Authorization: Bearer` — the guard accepts both. No localStorage, ever.

### Web auth

- `POST /auth/register`, `POST /auth/login` (email+password, argon2) → JWT in httpOnly cookie. **Auth response contract:** web login/register return `{ user }` only (`userResponseSchema` in `libs/shared`) — the JWT never appears in the JSON body. `POST /telegram/auth` returns `{ user, token }` (`telegramAuthResponseSchema`) for the Mini App in-memory Bearer fallback.
- Registration gate: `POST /auth/register` returns 404 when `REGISTRATION_ENABLED` is off (default: true in dev/test, false in production unless explicitly enabled).
- Cookie hardening: centralized `sessionCookieOptions` / `sessionCookieClearOptions` (`common/utils/session-cookie.ts`) — `httpOnly`, `SameSite=Lax`, `path=/`, `maxAge` from `JWT_EXPIRES_IN`, `secure: true` when `NODE_ENV=production` (false in dev for localhost HTTP); logout clears with the same attributes.
- CSRF: `SameSite=Lax` + global `OriginGuard` on POST/PUT/PATCH/DELETE — Origin (or Referer fallback) must match `PUBLIC_WEB_URL` or the API's own origin; requests without Origin/Referer are allowed only with a valid `Authorization: Bearer` token (Mini App, curl, Swagger).
- Guards on all `/dashboard/**` API routes; `@UseGuards(JwtAuthGuard)`.

---

## API Surface (NestJS modules)

| Module                    | Endpoints (prefix)                                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| auth                      | `/auth/*` register, login, logout, me                                                                                                        |
| users                     | `/users/:id` profile, linkTelegram                                                                                                           |
| connections               | `/connections` CRUD + `/connections/:id/sync`                                                                                                |
| usage                     | `GET /usage` (paginated list + filters), `GET /usage/aggregates` (day/model/provider), `POST /usage` (manual entry), `GET /usage/export.csv` |
| subscriptions             | `/subscriptions` CRUD + `/subscriptions/rollup`                                                                                              |
| budgets                   | `/budgets` CRUD + `/budgets/status`                                                                                                          |
| alerts                    | `GET /alerts` list (implemented 11, read-only); ack planned                                                                                  |
| telegram                  | `/telegram/auth`, WS + bot webhook `/telegram/bot`                                                                                           |
| forecast                  | `/forecast/overview`                                                                                                                         |
| graphql (**planned 14a**) | `/api/v1/graphql` — read-only BFF (queries only, no mutations; gated by `GRAPHQL_ENABLED`)                                                   |

GraphQL (planned) is served alongside REST at `/api/v1/graphql`; **writes, auth, webhooks and Mini App auth remain REST-only.**

Swagger/OpenAPI at `/docs`. **Policy (2026-12-21):** public in dev/test; in production `/docs` (plus `/docs-json`, `/docs-yaml`) is **disabled** unless both `SWAGGER_USER` and `SWAGGER_PASSWORD` are configured, in which case it requires HTTP Basic auth (timing-safe credential check).

---

## Env Vars (validated at startup — see `.env.example` + `apps/api/src/config/env.ts`)

- **Runtime:** `NODE_ENV` (development | test | production), `PORT` (default 3000), `TRUST_PROXY` (Express trust proxy; default 1 hop in production, false in dev).
- **Required:** `DATABASE_URL`, `REDIS_URL` (`redis://` or `rediss://` — BullMQ queues + shared rate-limit store + `/health`; never logged, may contain a password), `JWT_SECRET` (≥ 32 chars, `change-me…` placeholder rejected), `JWT_EXPIRES_IN` (default `7d`), `PUBLIC_WEB_URL`, `TELEGRAM_BOT_TOKEN` (non-empty; startup fails fast otherwise).
- **Encryption key (05 Connections):** `ENCRYPTION_KEY` — 64 hex chars (32 bytes) for AES-256-GCM provider-key encryption. **Required in production** (startup validation fails without it; load from SSM Parameter Store / Secrets Manager via the compute role, never `.env`). Optional in dev/test — when unset a key is derived from `JWT_SECRET`. **Future note:** changing/rotating the key makes existing `provider_connections.encrypted_api_key` rows unreadable; implement a key-version/dual-read migration before rotating.
- **Auth/security:** `REGISTRATION_ENABLED` (default true dev/test, false production), `SWAGGER_USER`, `SWAGGER_PASSWORD`, `RATE_LIMIT_TTL_MS` (60000), `RATE_LIMIT_GLOBAL_MAX` (120), `RATE_LIMIT_LOGIN_MAX` (5), `RATE_LIMIT_REGISTER_MAX` (10), `RATE_LIMIT_TELEGRAM_AUTH_MAX` (10).
- **Optional (Phase 2 / bot):** `OPENROUTER_BASE_URL`, `OPENROUTER_API_KEY`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `PUBLIC_API_URL`; `USAGE_SYNC_CRON` (BullMQ Job Scheduler pattern, 5 or 6 fields; default `0 * * * *` — active in 05a); `BUDGET_CHECK_CRON` (still reserved for item 12, not read by code).
- **Planned (not yet read by code — added with 14a / 18–19):**
  - `GRAPHQL_ENABLED` — read-only GraphQL BFF toggle (default false until 14a lands).
  - `AWS_REGION`, `AWS_ROLE_ARN` — GitHub Actions OIDC federation role for deploy/ECR push (CI only, not app runtime); no static AWS keys.
  - `BACKUP_BUCKET` / `S3_BUCKET` — nightly `pg_dump` backups and CSV export/import.
  - `SECRETS_PREFIX` — SSM Parameter Store path prefix for prod secrets.
- **Prod secrets (planned):** in AWS production, `JWT_SECRET`, `ENCRYPTION_KEY` and `TELEGRAM_BOT_TOKEN` are loaded at boot from SSM Parameter Store / Secrets Manager through the compute role (instance profile / task role / IRSA) — **no secrets in `.env` in prod**. Local dev keeps `.env` + `.env.example` as the contract.

Startup runs a zod schema over the environment (`ConfigModule.forRoot({ validate: validateEnv })`) and throws a single error listing every missing/invalid variable. Redis connectivity is also fail-fast at bootstrap: the scheduler registration times out within **5 s** if Redis is unreachable, so the API exits non-zero instead of listening in a degraded state.

---

## Delivery Tiers

### Tier 0 — daily dev (local)

`infra/docker/compose.yml` runs **Postgres 17 + Redis 7** (host :5433 / :6379; + pgAdmin optional). Web/API run natively (`pnpm dev`) for hot reload. Telegram webhook testing via `cloudflared tunnel` (documented in `library-docs.md`).
**Planned:** **LocalStack** (S3/SSM/IAM emulation) for AWS-dependent local work (19).

### Tier 1 — prod-like testing (local, before deploy)

`infra/docker/compose.prod.yml`: builds real multi-stage images (`Dockerfile.api`, `Dockerfile.web` serving via nginx) + Postgres + **Caddy** (auto-TLS via local CA/self-signed). Validates "prod mode" on the developer machine.
**Planned:** add Redis + dedicated worker service to `compose.prod.yml` (16).

### Tier 2 — production (personal)

- **Baseline (recommended):** single cheap VPS ($5/mo, Hetzner/DO) running `docker compose up -d` under Caddy (managed TLS). Deploy = GH Actions workflow `ssh → git pull → compose up -d → health check`. Nightly `pg_dump` to a volume (+ optional S3-compatible bucket).
- **AWS option (planned 18–19):** EC2 or ECS running the same compose/images — compute authenticates to AWS via **instance profile / ECS task role** (or **IRSA** on k8s); least-privilege role reads secrets from **SSM Parameter Store / Secrets Manager** (no `.env` secrets in prod) and writes nightly `pg_dump` + CSV export/import to **S3**; images live in **ECR**; deploy authenticates via **GitHub Actions OIDC** federation (`AWS_ROLE_ARN`, no static keys). All AWS infra in **Terraform**; LocalStack for local/CI emulation.
- **Portfolio tier (optional):** same VPS with **k3s** (single-node) or local **k3d** to actually run `/infra/k8s`. Manifests are always validated in CI via **kubeconform** regardless. **EKS is optional only — too expensive as a default target**; IRSA is demonstrated via k3d + Terraform/LocalStack instead of a paid cluster.

### CI (`.github/workflows/ci.yml`)

`pnpm install → lint → typecheck → test → (on main) docker build both images → hadolint → kubeconform (k8s manifests)`. Optionally a `deploy.yml` for VPS compose or k3s via kubeconfig secret.
**Planned (18–19):** GitHub OIDC → AWS role, ECR push + deploy on main; Terraform `fmt`/`validate` + **tflint** + **checkov** in CI; **LocalStack** service for S3/SSM/IAM tests. Every add-on lands as its own commit with a stated problem + "why not simpler" (product phases first, infra add-ons after).

---

## Considered and rejected

| Tech         | Decision                      | Reason                                                                                                                                                                        |
| ------------ | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RabbitMQ** | **Rejected** for this product | Single-user personal tool (hourly cron, hundreds of rows/day); retry/delayed jobs/distributed lock are already covered by BullMQ. No multi-consumer or routing-exchange need. |
| **Kafka**    | **Rejected** for this product | No event-stream, replay, or multi-consumer requirement; adopting it would force an event-sourcing detour for a ledger that is fine as Postgres rows.                          |

**Consider later only if a scale/replay need is proven** (e.g. multi-tenant fan-out, event replay, many independent consumers). Until then do not propose RabbitMQ/Kafka as an improvement; the queue is Redis + BullMQ (implemented 05a for `usage-sync`, extended in 12).

---

## Security Notes

- Encrypted secrets only: provider API keys encrypted server-side with AES-256-GCM (`ApiKeyCipher`; stored as `v1.<iv>.<tag>.<ciphertext>` base64url, random 12-byte IV per key). Master key from `ENCRYPTION_KEY` — **required (64 hex / 32 bytes) in production**, derived from `JWT_SECRET` in dev/test when unset. Production value comes from SSM Parameter Store / Secrets Manager (see "AWS secrets & backups flow"), never `.env`. **Future note:** rotating `ENCRYPTION_KEY` requires a key-version/dual-read migration — changing it makes existing `encrypted_api_key` values unreadable. API never returns encrypted or decrypted keys.
- Passwords hashed with argon2id. Telegram initData verified with HMAC (never trust client).
- API never returns decrypted keys or raw JWT secrets. CORS locked to `PUBLIC_WEB_URL`.
- **Env validation at bootstrap:** zod schema (`config/env.ts`) fails fast on missing/invalid vars; `JWT_SECRET` ≥ 32 chars and non-placeholder; `TELEGRAM_BOT_TOKEN` required (runtime empty-token workaround removed from `TelegramService`).
- **Cookies:** `cg_token` is `httpOnly`, `SameSite=Lax`, `path=/`, `secure` in production; logout clears with identical attributes so the cookie is actually removed. Web auth responses carry `{ user }` only — never the JWT in JSON.
- **Rate limiting:** `@nestjs/throttler` global default (120 req / 60 s per IP) + stricter per-route limits on `POST /auth/login` (5), `POST /auth/register` (10), `POST /telegram/auth` (10) — brute-force + argon2 memory-DoS protection; all limits configurable via `RATE_LIMIT_*` env. Store is the shared **Redis** `RedisThrottlerStorage` (custom atomic Lua script; keys `costguard:throttle:*:*` / `*:block`). The app Redis client uses bounded `connectTimeout`/`commandTimeout` (2 s), `maxRetriesPerRequest: 1` and `enableOfflineQueue: false`, so throttling fails closed quickly when Redis is down; `/health` is `@SkipThrottle()` so readiness can report `redis: down` as 503. `trust proxy` set from `TRUST_PROXY` so per-IP limits and secure cookies work behind Caddy.
- **HTTP hardening:** `helmet()` default security headers on all API responses (CSP etc. sent by the API origin, not the separate Angular app origin); `OriginGuard` CSRF check for state-changing requests (see Web auth); `/docs` disabled in production unless `SWAGGER_USER` + `SWAGGER_PASSWORD` are set (then HTTP Basic auth).
- **Lifecycle & readiness:** `app.enableShutdownHooks()` + `DbShutdownService` closes the postgres.js pool on shutdown. `RedisShutdownService` owns and closes **both** Redis connections — `REDIS_CLIENT` (app client) and `BULLMQ_REDIS_CLIENT` (BullMQ base connection) — via `quit()`, fallback `disconnect()`; BullMQ 6 treats a caller-supplied base ioredis connection as shared and does **not** close it. `GET /api/v1/health` (`@SkipThrottle()`) runs `SELECT 1` and Redis `PING` (2 s timeout) and returns 503 `{ status: 'error', database, redis, … }` if either the database or Redis is unavailable.
- **Background jobs / Redis:** BullMQ 6 queue state and the distributed lock (`SET NX PX` 60 s + Lua compare-and-delete) live in Redis; job side effects stay idempotent in Postgres (`dedupe_hash`, `FOR UPDATE`, stale-fetch guard where `fetchStartedAt <= lastSyncedAt` skips and `lastSyncedAt` stores the fetch start). Scheduler registration fails fast within 5 s if Redis is unreachable at startup; job payload/cron env validation rejects malformed data (`UnrecoverableError`). `REDIS_URL` is validated (`redis://`/`rediss://`) and never logged; provider keys never appear in job data/logs (`deltaMicroUsd` only). The QA `phase2-jobs` suite asserts the real throttler Lua boundary (5×401 → 429 + `Retry-After-login` + block key) and lock skip/release via job return values and DB snapshots.
- **Deferred (unchanged):** JWT revocation/denylist, CSRF double-submit token (origin check + SameSite=Lax + CORS cover current web flow), pino/observability stack, Docker/k8s/deploy work.
  - **Planned (2026-12-21 decision):** optional aggregate cache and optional JWT `jti` denylist ride on the same Redis instance (own thin slices, not yet implemented); `budget-check`/`alert-delivery` queues + Telegram retry land in item 12. pino/observability stays deferred; backups are covered by the planned S3 `pg_dump` (19).
- K8s secrets are placeholders; use Sealed Secrets / external secrets manager before any real deployment. **Planned (19):** in AWS prod, secrets come from SSM Parameter Store / Secrets Manager via compute role (no `.env` secrets).
