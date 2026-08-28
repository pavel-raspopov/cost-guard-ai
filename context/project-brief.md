# CostGuard AI — Product Brief

## Goal

Build a truly useful personal tool: **CostGuard AI** — a single ledger for AI token spend and developer-subscription costs, with a live web dashboard, a Telegram Mini App for mobile glances, and Telegram bot alerts that fire before budgets break.

Treat the result as a portfolio-grade product: architecture, tests, CI/CD, Docker, and Kubernetes manifests demonstrate an enterprise delivery workflow — even though the app itself is personal/self-hosted with **no billing** and **no pricing plans**.

## Scope

Focused scope — every feature earns its place:

- **Web dashboard** (`apps/web`, Angular): live spend analytics for AI tokens (per provider/model/day), the subscriptions ledger, budget status, and cost forecasting.
- **Telegram Mini App**: the "am I on track today?" surface — current month spend vs budget, top spenders, quick manual entry, latest alert.
- **Telegram bot** (grammY): budget threshold alerts (50/80/100%) with a deep link into the Mini App.
- **Automatic usage sync** from OpenRouter (`GET /api/v1/key` cumulative `usage` snapshots → deltas), plus manual spend entry.
- **Budgets**: total / per-provider / per-category with weekly or monthly periods.

## Stack

- **Apps:** Angular 22 (standalone, signals, zoneless) + Tailwind 4 · NestJS 12 (ESM, modular)
- **Data:** PostgreSQL 17 + Drizzle ORM (type-safe schema + `drizzle-kit` migrations)
- **Telegram:** `@telegram-apps/sdk` 3.x (Mini App) + grammY (Bot)
- **Tooling:** pnpm + Turborepo monorepo · Vitest 4 · Docker Compose (dev + prod) · k8s manifests validated by kubeconform · GitHub Actions

## What good looks like

- Link one OpenRouter key, add a couple of subscriptions, and within a day the dashboard shows real spend trends and a forecast.
- When a budget crosses 80%, a Telegram alert arrives with one tap into the Mini App.
- No double-counted usage — sync is idempotent and re-run safe.
- The repo reads like an enterprise project: clean architecture, CI green, containers, manifests.
