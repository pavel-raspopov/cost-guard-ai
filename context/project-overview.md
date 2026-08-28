# Project Overview

## About the Project

**CostGuard AI** is a personal AI-token & SaaS-subscription budget tracker. It ingests cumulative usage from OpenRouter, lets the user add recurring dev subscriptions and manual AI spends, applies budgets, and pushes threshold alerts to Telegram. It ships as a **monorepo** with an Angular web dashboard and a Telegram Mini App sharing one NestJS API and one PostgreSQL schema.

This repo implements the tool described in `context/project-brief.md` (source of truth). Personal/portfolio: no billing, no plans.

---

## The Problem It Solves

AI spend hides in provider dashboards and app-login silos; subscriptions sit in recurring invoices; budgets are hyphens in a spreadsheet. When a runaway agent or model tab burns through credits, you find out on the invoice. CostGuard consolidates it: one ledger, one glance, one alert before the damage.

---

## Niche

**Personal finance-style tracking for AI/developer spend.** Single user (the author) with OpenRouter as the automatic data source and manual entry everywhere else. Schema is shaped so multi-tenant _could_ be added later, but nothing is built for it now.

---

## Surfaces & Pages

### Web dashboard (`apps/web`, Angular)

```
/                      → Landing (product story + "open dashboard")
/login                 → Email/password login (JWT httpOnly cookie)
/dashboard             → Overview: month spend vs budget, sparkline, top models, alert feed
/dashboard/usage       → AI token spend analytics: charts by day/model/provider, table
/dashboard/subscriptions → Recurring cost ledger: CRUD, next renewals, monthly rollup
/dashboard/budgets     → Budget lines: scope, period, limit, thresholds, status
/dashboard/settings    → Profile, provider connections (OpenRouter key), Telegram link
```

### Telegram Mini App (`apps/web`, Telegram surface)

```
/telegram               → "Am I on track?" month summary: budget progress, top spenders,
                          quick manual entry, latest alerts. Auth = initData only.
```

### Telegram Bot (`apps/api` with grammY)

- `/start` → link account, open Mini App.
- Push alerts on threshold crossings (budget inbox). `/budgets` command lists status.

---

## Core User Flows

### Connect OpenRouter

- Settings → add provider connection → paste an OpenRouter API key.
- Key is stored **encrypted (AES-256-GCM)**; only the server ever sees it.
- On save, first sync runs: snapshot `GET /api/v1/key` → store `usage_*` counters.

### Sync usage (scheduled)

- Every hour (configurable cron): fetch latest `usage` for each connection → delta vs last snapshot → write `usage_transactions` rows (`source=api_sync`, dedupe hash of `(connection_id, occurred_at)`).
- Manual "Sync now" on the dashboard runs the same path.

### Add a subscription

- Dashboard → Subscriptions → add (name, vendor, category, price, currency, billing cycle, next renewal).
- Monthly rollup normalizes yearly → monthly internally (µUSD/mo).

### Set a budget

- Budgets → new ($ / month or $ / week, scope total|provider|category `scope_ref`).
- Evaluation job checks spend in the period vs limit × threshold → creates `alert_events` (deduped per period+threshold) → Telegram push.

### Forecast ("will I exceed?")

- Dashboard forecast card: linear/trend projection from the last 30 days vs budget for the remaining period days → "On pace to exceed on the 22nd".

---

## Out of Scope (do not build)

- Billing, pricing plans, Stripe, payments of any kind
- Multi-tenant orgs, teams, roles, SSO (schema-tolerant only)
- OpenAI/Anthropic automatic sync for v1 (manual entry covers it)
- Heavy BI: only CSV export + the dashboard charts
- Native mobile apps (Mini App is the mobile surface)
- Public register-and-join onboarding (single local account; registration is a settings-time action)

---

## Deliverables (from brief)

1. Monorepo (pnpm + Turborepo) with Angular 22 + NestJS 12 + libs/shared, CI green from day one.
2. Working product: sync → ledger → budgets → alerts → forecast, on web + Telegram Mini App.
3. Containerization (compose dev + prod images) + validated k8s manifests + CI/CD.

---

## Success Criteria

- One OpenRouter key + two subscriptions added → same-day real analytics and a forecast.
- Crossing 80% of a budget pushes a Telegram alert that deep-links into the Mini App.
- Sync can be re-run repeatedly without duplicating a cent.
- `pnpm test` green, Docker prod images build, CI passes, manifests validate.
