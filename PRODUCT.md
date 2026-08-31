# Product

## Platform

web

(Telegram Mini App + bot are UI/notification surfaces built on the web app — the platform value feeds the design tooling, which supports `web`, `ios`, `android`, `adaptive`.)

## Stack

Angular 22 (standalone, signals, zoneless) + NestJS 12 (ESM) + PostgreSQL 17 + Drizzle ORM 0.45 + Tailwind CSS v4 + pnpm/Turborepo monorepo. Confirmed in `context/architecture.md`. Build state is tracked in `context/progress-tracker.md` (Phase 1 in progress).

## Users

Primary: the author (one developer) who wants a unified, low-friction view of AI token spend across OpenRouter and recurring dev-tool subscriptions, with proactive budget alerts in Telegram.

Secondary: reviewers of this portfolio project — treat the product as if real users will use it tomorrow. Polish, docs, and honest scope claims matter.

## Product Purpose

**CostGuard AI** turns scattered AI-token and SaaS spending into a single ledger: a live dashboard for spend analytics and forecasting, plus a Telegram Mini App for glanceable balances on the go. Budgets trigger Telegram bot alerts before spend spirals. Success: link an OpenRouter key, add a few subscriptions, and every day know exactly where AI money went and whether this month stays on budget.

## Positioning

Personal/portfolio tool — deliberately **not monetized**: no billing, no plans, no Stripe. Competing with spreadsheets and provider dashboards by being faster to glance at and better at predicting overspend. The repo doubles as a demonstration of an enterprise-grade AI-assisted delivery workflow (context system, CI/CD, Docker, K8s manifests).

## Operating Context

- Backend: **NestJS 12** API + **PostgreSQL/Drizzle**; self-hostable via Docker.
- AI telemetry: **OpenRouter** is the primary provider for automatic sync (its `GET /api/v1/key` returns authoritative `usage`/`usage_monthly`); OpenAI/Anthropic sync deferred.
- Telegram: **Bot** (grammY) for alerts + **Mini App** (Web App inside Telegram) for mobile glance; Mini App auth = server-validated `initData`, no password.
- Web auth: local email/password (JWT) with JWT_HTTP-only cookie; Telegram accounts can be linked for cross-surface identity.
- Single-user personal tool in this iteration; schema is designed so multi-tenant can be added later without a rewrite.

## Capabilities and Constraints

In scope: web dashboard (usage analytics, subscriptions ledger, budgets, forecasts), OpenRouter automatic sync + manual entry, Telegram Mini App (balance, budgets, quick entry), Telegram bot budget alerts, Docker local dev + prod-mode compose, K8s manifests validated by CI, GitHub Actions pipeline.

Explicitly out of scope: billing/pricing/Stripe, multi-tenant orgs and roles, SSO, OpenAI/Anthropic automatic sync (manual entry only for now), heavy BI/export tooling beyond CSV, native mobile apps.

Build state: tracked in `context/progress-tracker.md`. `context/*` docs are binding technical authority; `project-brief.md` wins on product requirements.

## Brand Commitments

- Name: **CostGuard AI**
- Voice: precise, calm, confident — a good CFO, not a hype dashboard.
- Visual system: `DESIGN.md` + `context/ui-tokens.md` (**"The Precise Ledger"**: cool dark slate surfaces, one emerald accent, tabular monospace numbers, Inter for UI). No purple-AI gradients.

## Evidence on Hand

**None** (personal tool, no testimonials). All claims about the product must be truthful to shipped features.

## Pricing (gated features)

None — free/self-hosted personal tool. No plans, no gates.

## Product Principles

1. **One ledger of truth.** Token spend and subscription costs live in one place with one money unit (µUSD micro-dollars, integer arithmetic).
2. **Alerts before anger.** Budget warnings arrive in Telegram before spend crosses the threshold — defensible defaults (50/80/100%) with per-budget overrides, no silent failures.
3. **Glanceable > exhaustive.** The Mini App answers "am I on track today?" in one screen; the dashboard holds the depth.
4. **Sync is idempotent.** Usage sync never double-counts — dedupe hashes make re-runs safe.
5. **Honest scope.** This is a personal/portfolio tool with enterprise-grade bones — no invented features, no fake metrics.
