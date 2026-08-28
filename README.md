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

## Layout

```
apps/web       → Angular dashboard + Telegram Mini App surface
apps/api       → NestJS 12 API (modules: auth, connections, usage, subscriptions,
                 budgets, alerts, telegram, forecast) + Drizzle schema/migrations
libs/shared    → zod DTOs, enums, money.ts (µUSD), forecast.ts  (framework-free)
infra/docker   → compose.yml (Postgres dev) · compose.prod.yml · Dockerfiles
infra/k8s      → Deployments/Services/Ingress/ConfigMap/Secrets (+ kustomize)
context/       → AI-agent authoritative docs (brief, architecture, standards, …)
```

## Quickstart (local dev)

Prereqs: Node ≥ 22.22, pnpm ≥ 9, Docker.

```bash
pnpm install
docker compose -f infra/docker/compose.yml up -d postgres   # Postgres on :5433
cp .env.example .env                                         # set JWT_SECRET etc.
pnpm db:generate && pnpm db:migrate                          # Drizzle migration
pnpm db:seed                                                 # demo data (optional)
pnpm dev                                                     # API :3000 · web :4200
```

- API docs (Swagger): http://localhost:3000/docs
- API prefix: `/api/v1`

## Commands

```bash
pnpm build          # turbo: shared → api → web
pnpm test           # Vitest (shared unit + api + web component)
pnpm typecheck      # tsc --noEmit (api/shared) + ng build dev (web)
pnpm lint           # oxlint across packages
pnpm format         # prettier --write .
```

## Product notes

- Personal/self-hosted tool — **no billing, no plans** (see `PRODUCT.md`).
- OpenRouter sync uses snapshot-deltas of `GET /api/v1/key` (idempotent via `dedupe_hash`).
- Delivery tiers: dev compose → prod-like compose (real images + Caddy) → single-VPS compose or optional k3s/k3d.

## Docs

`context/…` holds the authoritative engineering + product docs (project brief, architecture, data model, UI tokens, build plan, progress tracker). `AGENTS.md` / `.clinerules` describe the AI-assisted delivery workflow used on this repo.

License: MIT.
