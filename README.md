# CostGuard AI

> The Precise Ledger — AI token & SaaS subscription budget tracker.

A personal/portfolio tool that consolidates AI spending (OpenRouter) and recurring developer-subscription costs into **one ledger**, forecasts overspend, and pushes **Telegram alerts** before budgets break — served by a live **web dashboard** and a **Telegram Mini App**.

## Stack

| Layer    | Choice                                                                                |
| -------- | ------------------------------------------------------------------------------------- |
| Monorepo | pnpm workspaces + Turborepo                                                           |
| Web      | Angular 22 (standalone, **zoneless**, signals), Tailwind CSS v4 tokens                |
| API      | NestJS 12 (ESM), zod-validated DTOs, Swagger/OpenAPI                                  |
| Data     | PostgreSQL 17 + Drizzle ORM (`drizzle-kit` migrations)                                |
| Telegram | `@telegram-apps/sdk` 3.x (Mini App) · grammY (bot alerts)                             |
| Money    | integer µUSD (micro-dollars) everywhere, via `@costguard/shared`                      |
| Quality  | Vitest 4, oxlint, Prettier, TS strict                                                 |
| Delivery | Docker Compose (dev + prod), k8s manifests (kubeconform-validated), GitHub Actions CI |
| Jobs     | Redis 7 + BullMQ — `usage-sync` scheduler, retry/backoff, delayed retries, distributed lock, `usage-sync` queue/worker, and shared Redis rate-limit store |
| Analytics *(planned)* | GraphQL read-only BFF (`/api/v1/graphql`, code-first + DataLoader; REST for auth/webhooks/writes) |
| Cloud *(planned)* | AWS subset via Terraform + LocalStack: S3 backups/CSV, SSM/Secrets Manager, GitHub OIDC IAM roles, ECR |

## Layout

```
apps/web       → Angular dashboard + Telegram Mini App surface
apps/api       → NestJS 12 API (modules: auth, connections, usage, subscriptions,
                 budgets, alerts, telegram, forecast) + Drizzle schema/migrations
libs/shared    → zod DTOs, enums, money.ts (µUSD), forecast.ts  (framework-free)
infra/docker   → compose.yml (Postgres dev + Redis) · compose.prod.yml · Dockerfiles
infra/k8s      → Deployments/Services/Ingress/ConfigMap/Secrets (+ kustomize)
context/       → AI-agent authoritative docs (brief, architecture, standards, …)
```

## Quickstart (local dev)

Prereqs: Node ≥ 22.22, pnpm ≥ 9, Docker.

```bash
pnpm install
docker compose -f infra/docker/compose.yml up -d postgres redis  # Postgres :5433 · Redis :6379
cp .env.example .env                                         # set JWT_SECRET etc.
pnpm db:generate && pnpm db:migrate                          # Drizzle migration
pnpm db:seed                                                 # demo data (optional)
pnpm dev                                                     # API :3000 · web :4200
```

- API docs (Swagger): http://localhost:3000/docs
- API prefix: `/api/v1`
- The API requires Redis at startup: if Redis is unreachable, scheduler registration times out and the process exits non-zero within ~5s (fail fast). `GET /api/v1/health` reports both database and Redis readiness (503 if either is down).

## Commands

```bash
pnpm build          # turbo: shared → api → web
pnpm test           # Vitest (shared unit + api + web component)
pnpm typecheck      # tsc --noEmit (api/shared) + ng build dev (web)
pnpm lint           # oxlint across packages
pnpm format         # prettier --write .
pnpm qa             # live browser verification (scripts/qa; dev Postgres + Redis up)
```

## Product notes

- Personal/self-hosted tool — **no billing, no plans** (see `PRODUCT.md`).
- OpenRouter sync uses snapshot-deltas of `GET /api/v1/key` (idempotent via `dedupe_hash`). Scheduled sync runs hourly via a BullMQ 6 Job Scheduler (`USAGE_SYNC_CRON`, default `0 * * * *`) → `usage-sync` queue → per-connection worker reusing the same idempotent service; **manual "Sync now" stays synchronous**. `REDIS_URL` (`redis://` or `rediss://`) is **required** in every environment.
- Why Redis + BullMQ: in-process cron dies with the process, cannot retry with backoff/delayed jobs, and cannot coordinate replicas; Redis + BullMQ covers scheduling, retries/delayed jobs and a distributed lock, and doubles as the shared rate-limit store (and `/health` dependency) with no extra Postgres schema. RabbitMQ and Kafka are rejected for this single-user tool (no event-stream/replay need) — reconsider only if scale/replay need is proven.
- Provider API keys are stored AES-256-GCM encrypted server-side. `ENCRYPTION_KEY` (64 hex) is required in production (dev/test falls back to deriving from `JWT_SECRET`); rotating it later needs a key-version/dual-read migration — see `.env.example` + `context/architecture.md`.
- Delivery tiers: dev compose → prod-like compose (real images + Caddy) → single-VPS compose or optional k3s/k3d; planned AWS option (EC2/ECS compose or k3s, S3 backups, SSM secrets, OIDC deploy, Terraform) — EKS optional only.
- Planned extensions (not yet implemented — see `context/build-plan.md`): budget-check/alert-delivery BullMQ queues + Telegram retry (item 12), **14a** GraphQL read-BFF, **18–19** AWS delivery/IaC. Each new tech = its own commit with problem + why-not-simpler.

## Docs

`context/…` holds the authoritative engineering + product docs (project brief, architecture, data model, UI tokens, build plan, progress tracker). `AGENTS.md` / `.clinerules` describe the AI-assisted delivery workflow used on this repo.

License: MIT.
