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

### 06 Usage aggregation API

**Logic:** `/usage` list + aggregates (day/model/provider), manual create, idempotent sync path, CSV export. Tests for dedupe (re-run safe).

### 07 Dashboard on real data

**UI:** overview + usage pages switch mock → live aggregates; empty states.

---

## Phase 3 — Subscriptions

### 08 Subscriptions API

**Logic:** CRUD + monthly rollup (µUSD/mo normalization, active only).

### 09 Subscriptions UI

**UI:** ledger table, add/edit dialog, rollup card (mock first → live).

---

## Phase 4 — Budgets & Telegram Alerts

### 10 Budgets API

**Logic:** CRUD + `/budgets/status` (spend vs limit + thresholds per scope/period).

### 11 Budgets UI

**UI:** budgets list w/ progress meters, create/edit dialog, alert history.

### 12 Bot + alert pipeline

**Logic (tests first):** budget check job → `alert_events` dedupe → grammY push; `/start`, `/budgets`; webhook + cloudflared dev flow.

### 13 Mini App live

**UI:** Today + Budgets pages → live API; alerts include "Open in Telegram" flow.

---

## Phase 5 — Forecasting + Polish

### 14 Forecast API + card

**Logic:** `libs/shared/forecast.ts` linear regression; `/forecast/overview` wired to dashboard card + Mini App hero ("on pace to exceed on the 22nd").

### 15 Hardening

**Logic/UI:** error states, loading skeletons, a11y pass, CSV export, README, `.env.example` final, seed demo script.

---

## Phase 6 — Delivery

### 16 Containers

**Logic:** multi-stage `Dockerfile.web` (nginx) + `Dockerfile.api`; `compose.prod.yml` with Caddy; hadolint clean.

### 17 Kubernetes manifests

**Logic:** `/infra/k8s` deployment/service/ingress/configmap/secret + kustomize; validated by kubeconform in CI; optional k3d/k3s deploy doc.

### 18 CI/CD + repo finalize

**Logic:** CI covers lint→typecheck→test→image build→kubeconform; optional deploy workflow (VPS compose or k3s). Public README, LICENSE, screenshot assets.

---

## Phase Checklist (mirrors progress-tracker)

- [x] 00 Workspace
- [x] 01 Database up
- [x] 02 Auth API
- [x] 03 Web shell
- [x] 04 Telegram Mini App shell
- [ ] 05 Connections
- [ ] 06 Usage aggregation API
- [ ] 07 Dashboard on real data
- [ ] 08 Subscriptions API
- [ ] 09 Subscriptions UI
- [ ] 10 Budgets API
- [ ] 11 Budgets UI
- [ ] 12 Bot + alert pipeline
- [ ] 13 Mini App live
- [ ] 14 Forecast API + card
- [ ] 15 Hardening
- [ ] 16 Containers
- [ ] 17 Kubernetes manifests
- [ ] 18 CI/CD + repo finalize
