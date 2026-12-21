# Architecture

## Stack (locked)

| Layer      | Tool                                                       | Purpose                                     |
| ---------- | ---------------------------------------------------------- | ------------------------------------------- |
| Monorepo   | pnpm workspaces + Turborepo                                | Apps, shared lib, pipelined scripts         |
| Web app    | Angular 22 (standalone, signals, **zoneless**)             | Dashboard + Telegram Mini App               |
| Styling    | Tailwind CSS v4 `@theme` tokens                            | UI (dark-first)                             |
| API        | NestJS 12 (ESM, TypeScript strict)                         | REST + WS + bot webhook                     |
| Validation | zod (in `libs/shared`)                                     | DTOs shared by both apps                    |
| Database   | PostgreSQL 17 + Drizzle ORM 0.45                           | Schema, queries, migrations (`drizzle-kit`) |
| Telegram   | `@telegram-apps/sdk` 3.x (Mini App) + grammY (bot)         | Mobile surface + alerts                     |
| Money      | integer µUSD (micro-dollars, bigint)                       | One unit across ledger, budgets, forecasts  |
| Tests      | Vitest 4                                                   | Unit + component + integration              |
| Delivery   | Docker Compose (dev/prod) + k8s manifests + GitHub Actions | Local → prod-like → optional k3s            |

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
│                     budgets, alerts, telegram, forecasting),
│           common/ (guards, interceptors, filter, types) }
├── libs/shared/                               # zod DTOs, enums, money.ts, forecast.ts
├── infra/
│   ├── docker/                                # Dockerfile.web, Dockerfile.api, compose.yml,
│   │                                          #   compose.prod.yml, caddy/Caddyfile
│   └── k8s/                                   # deployment/, service/, ingress/, configmap.yaml,
│                                              #   secret.yaml (SealedSecret-style), kustomization.yaml
├── .github/workflows/ci.yml                   # lint → typecheck → test → image build → kubeconform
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

| Column        | Type              | Notes                                                               |
| ------------- | ----------------- | ------------------------------------------------------------------- |
| id            | uuid PK           |                                                                     |
| budget_id     | uuid FK → budgets |                                                                     |
| user_id       | uuid FK           |                                                                     |
| threshold_pct | integer           |                                                                     |
| period_key    | text              | budget period key: `'2026-12'` (monthly) / `'2026-W51'` (weekly)    |
| message       | text              |                                                                     |
| delivered_at  | timestamptz       | when the alert was delivered (not part of the dedupe key)           |
| created_at    | timestamptz       |                                                                     |

`period_key` is computed from the budget `period` + the user's `timezone` (monthly `YYYY-MM`, weekly ISO `YYYY-Www`) and stored on insert. Unique index `alert_events_budget_threshold_period_idx` on `(budget_id, threshold_pct, period_key)` — one alert per threshold per budget period; re-runs / restarts never duplicate (the previous full-`delivered_at` index could not dedupe a period). Migration: `drizzle/0001_premium_pyro.sql`.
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

Idempotent by `dedupe_hash` unique — re-runs, failures, and manual replays never double-count. Unknown models attributed as `model=null`, provider `openrouter`.

### Telegram alert pipeline

```
budget check (cron / post-sync)
  → aggregate spend per budget scope/period from usage_transactions+subscriptions
  → for each threshold ≤ pct: insert alert_events (skip if exists for period+threshold)
  → grammY: sendMessage(chat_id, message + mini-app deep link)
```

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

| Module        | Endpoints (prefix)                                                         |
| ------------- | -------------------------------------------------------------------------- |
| auth          | `/auth/*` register, login, logout, me                                      |
| users         | `/users/:id` profile, linkTelegram                                         |
| connections   | `/connections` CRUD + `/connections/:id/sync`                              |
| usage         | `/usage/*` list, aggregate (day/model/provider), manual create, CSV export |
| subscriptions | `/subscriptions` CRUD + `/subscriptions/rollup`                            |
| budgets       | `/budgets` CRUD + `/budgets/status`                                        |
| alerts        | `/alerts` list, ack                                                        |
| telegram      | `/telegram/auth`, WS + bot webhook `/telegram/bot`                         |
| forecast      | `/forecast/overview`                                                       |

Swagger/OpenAPI at `/docs`. **Policy (2026-12-21):** public in dev/test; in production `/docs` (plus `/docs-json`, `/docs-yaml`) is **disabled** unless both `SWAGGER_USER` and `SWAGGER_PASSWORD` are configured, in which case it requires HTTP Basic auth (timing-safe credential check).

---

## Env Vars (validated at startup — see `.env.example` + `apps/api/src/config/env.ts`)

- **Runtime:** `NODE_ENV` (development | test | production), `PORT` (default 3000), `TRUST_PROXY` (Express trust proxy; default 1 hop in production, false in dev).
- **Required:** `DATABASE_URL`, `JWT_SECRET` (≥ 32 chars, `change-me…` placeholder rejected), `JWT_EXPIRES_IN` (default `7d`), `PUBLIC_WEB_URL`, `TELEGRAM_BOT_TOKEN` (non-empty; startup fails fast otherwise).
- **Auth/security:** `REGISTRATION_ENABLED` (default true dev/test, false production), `SWAGGER_USER`, `SWAGGER_PASSWORD`, `RATE_LIMIT_TTL_MS` (60000), `RATE_LIMIT_GLOBAL_MAX` (120), `RATE_LIMIT_LOGIN_MAX` (5), `RATE_LIMIT_REGISTER_MAX` (10), `RATE_LIMIT_TELEGRAM_AUTH_MAX` (10).
- **Optional (Phase 2 / bot):** `OPENROUTER_BASE_URL`, `OPENROUTER_API_KEY`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `PUBLIC_API_URL`, `USAGE_SYNC_CRON`, `BUDGET_CHECK_CRON`.

Startup runs a zod schema over the environment (`ConfigModule.forRoot({ validate: validateEnv })`) and throws a single error listing every missing/invalid variable.

---

## Delivery Tiers

### Tier 0 — daily dev (local)

`infra/docker/compose.yml` runs only **Postgres 17** (+ pgAdmin optional). Web/API run natively (`pnpm dev`) for hot reload. Telegram webhook testing via `cloudflared tunnel` (documented in `library-docs.md`).

### Tier 1 — prod-like testing (local, before deploy)

`infra/docker/compose.prod.yml`: builds real multi-stage images (`Dockerfile.api`, `Dockerfile.web` serving via nginx) + Postgres + **Caddy** (auto-TLS via local CA/self-signed). Validates "prod mode" on the developer machine.

### Tier 2 — production (personal)

- **Baseline (recommended):** single cheap VPS ($5/mo, Hetzner/DO) running `docker compose up -d` under Caddy (managed TLS). Deploy = GH Actions workflow `ssh → git pull → compose up -d → health check`. Nightly `pg_dump` to a volume (+ optional S3-compatible bucket).
- **Portfolio tier (optional):** same VPS with **k3s** (single-node) or local **k3d** to actually run `/infra/k8s`. Manifests are always validated in CI via **kubeconform** regardless.

### CI (`.github/workflows/ci.yml`)

`pnpm install → lint → typecheck → test → (on main) docker build both images → hadolint → kubeconform (k8s manifests)`. Optionally a `deploy.yml` for VPS compose or k3s via kubeconfig secret.

---

## Security Notes

- Encrypted secrets only: provider API keys AES-256-GCM server-side (key from env `ENCRYPTION_KEY`, derived from JWT_SECRET in dev).
- Passwords hashed with argon2id. Telegram initData verified with HMAC (never trust client).
- API never returns decrypted keys or raw JWT secrets. CORS locked to `PUBLIC_WEB_URL`.
- **Env validation at bootstrap:** zod schema (`config/env.ts`) fails fast on missing/invalid vars; `JWT_SECRET` ≥ 32 chars and non-placeholder; `TELEGRAM_BOT_TOKEN` required (runtime empty-token workaround removed from `TelegramService`).
- **Cookies:** `cg_token` is `httpOnly`, `SameSite=Lax`, `path=/`, `secure` in production; logout clears with identical attributes so the cookie is actually removed. Web auth responses carry `{ user }` only — never the JWT in JSON.
- **Rate limiting:** `@nestjs/throttler` global default (120 req / 60 s per IP) + stricter per-route limits on `POST /auth/login` (5), `POST /auth/register` (10), `POST /telegram/auth` (10) — brute-force + argon2 memory-DoS protection; all limits configurable via `RATE_LIMIT_*` env. In-memory store (single instance; shared store deferred). `trust proxy` set from `TRUST_PROXY` so per-IP limits and secure cookies work behind Caddy.
- **HTTP hardening:** `helmet()` default security headers on all API responses (CSP etc. sent by the API origin, not the separate Angular app origin); `OriginGuard` CSRF check for state-changing requests (see Web auth); `/docs` disabled in production unless `SWAGGER_USER` + `SWAGGER_PASSWORD` are set (then HTTP Basic auth).
- **Lifecycle & readiness:** `app.enableShutdownHooks()` + `DbShutdownService` closes the postgres.js pool on shutdown (graceful restarts; future cron jobs can hook `onApplicationShutdown`); `GET /api/v1/health` runs `SELECT 1` and returns 503 when the database is unavailable.
- **Deferred (unchanged):** Redis/caching, JWT revocation/denylist, CSRF double-submit token (origin check + SameSite=Lax + CORS cover current web flow), pino/observability stack, Docker/k8s/deploy work.
- K8s secrets are placeholders; use Sealed Secrets / external secrets manager before any real deployment.
