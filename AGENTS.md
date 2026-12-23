---
description: Instructions for building CostGuard AI with AI agents
globs: *
alwaysApply: true
---

## Session start (mandatory, before any other step)

Applies to **every new session** — even one-off tiny tasks — and takes precedence over Context Efficiency below.

1. **Restore memory:** run the `remember` skill in Restore mode (`/remember restore` — read `memory.md`). Restore is read-only: report the prior state in 1–3 lines, then proceed with the task. If `memory.md` is missing, say so and continue. Skip only if the user explicitly says in this session not to restore memory (e.g. "don't restore memory", "без restore").
2. **Task Observer:** then load `.claude/skills/task-observer/SKILL.md` and follow its Session Start Protocol (step 2 under Context Efficiency below).

## Context Efficiency & Sub-Agent Execution

1. **Targeted Context Loading:**
   - Do not read documentation files (`context/*`) "just in case".
   - Read UI/architecture rule files ONLY if the current subtask explicitly requires them.

2. **Session start — Task Observer (after memory restore, see Session start above):**
   - At the start of any task-oriented session (any interaction where you will use tools and produce deliverables), load `.claude/skills/task-observer/SKILL.md` and follow its Session Start Protocol **before** beginning work. This captures skill-improvement opportunities. Check the observation log for OPEN observations tagged to the skills you use and apply them.

3. **Concise Reporting:**
   - When returning results, provide a brief summary (3–5 bullets): what was done, which files changed, verification status.
   - Do not recap your entire thought process.

4. **Ban on Exhaustive Searches:**
   - If you cannot find a required file within 2–3 search attempts, stop and ask instead of scanning the entire repository.

## Read Before Anything Else

Read in this exact order before any implementation:

1. context/project-brief.md
2. context/project-overview.md
3. context/architecture.md
4. context/ui-tokens.md
5. DESIGN.md (impeccable-portable design-system mirror; `ui-tokens.md` wins on conflict)
6. context/ui-rules.md
7. context/ui-registry.md
8. context/code-standards.md
9. context/library-docs.md
10. context/build-plan.md
11. context/progress-tracker.md

`context/project-brief.md` is the single source of truth for product requirements. Do not contradict it.

## Rules That Never Change

- Never hardcode hex values or raw Tailwind palette classes — use tokens from `context/ui-tokens.md` (portable spec: root `DESIGN.md`).
- Money is integer µUSD, only via `libs/shared/money.ts`. No float money anywhere.
- All numeric UI uses `font-num` + `tabular-nums`.
- Angular `angularCompilerOptions.strict` stays ON (`strictTemplates`) — template type errors are compile errors, not runtime surprises.
- Update `context/progress-tracker.md` and `context/ui-registry.md` after every feature.
- Before any third-party library — load its installed skill (if any), read `context/library-docs.md`, and pull current docs via Context7 MCP (`resolve-library-id` → `query-docs`) or the `find-docs` skill.
- Dev-process artifacts (`memory.md`, `skill-observations/`, `skill-updates/`, `docs/superpowers/plans/`, `.claude/settings.local.json`, `ai_studio_code.txt`, `.impeccable/*` except `design.json`) are gitignored and local-only — never commit them. Harness files (`AGENTS.md`, `.clinerules`, `context/*`, skills, `skills-lock.json`) stay tracked.
- **User-visible features are "done" only after live browser verification** (puppeteer: real clicks, unhappy path, console sweep) and contract tests asserting API responses against the shared zod schemas — see the verification-before-completion skill's "verification ladder".
- If the same problem persists after one corrective prompt — stop immediately and run `/recover`.
- Angular: zoneless + signals + new control flow only. NestJS: ESM + modular (DTO→service→repository). Drizzle: schema in `apps/api/src/db/schema.ts`, migrations via drizzle-kit.
- Never commit `.env`, real API keys, or secrets. **Planned AWS delivery:** prod secrets (`JWT_SECRET`, `ENCRYPTION_KEY`, `TELEGRAM_BOT_TOKEN`) load from SSM Parameter Store / Secrets Manager via the compute role — no secrets in `.env` in prod; GitHub Actions → AWS uses OIDC federation (no static keys).
- **Background jobs & GraphQL:** 05a Redis + BullMQ **usage-sync** jobs are implemented (BullMQ 6 Job Scheduler `usage-sync-cron` → `usage-sync` queue/worker, retry/backoff, delayed retries, distributed lock; state in Redis, not Postgres) — production scheduled work runs as idempotent **BullMQ** jobs on Redis, never in-process cron; remaining job work (`budget-check`/`alert-delivery` queues + Telegram retry) lands in **12**. **GraphQL** (`/api/v1/graphql`, planned **14a**) is a **read-only BFF** with DataLoader + depth/complexity limits; auth, webhooks and all writes stay REST.
- **RabbitMQ and Kafka are rejected for this product** — never propose/install them without a proven scale/replay need. **Every new technology lands as its own feature commit** stating the problem and "why not simpler"; product phases come first, infra add-ons after.

## Available Skills

Skills are installed in-repo (vendored) so any agent runtime (Cline, Claude Code, Cursor) can load them:

- **Superpowers + JS-Mastery suite:** `./.agents/skills/<name>/SKILL.md` (architect, brainstorming, writing-plans, executing-plans, test-driven-development, systematic-debugging, verification-before-completion, feature-review, recover, remember, imprint, using-superpowers, tailwind-*).
- **Task observer:** `./.claude/skills/task-observer/SKILL.md`.
- **Impeccable (design):** `./.cursor/skills/impeccable/SKILL.md` + `scripts/`; run `node .cursor/skills/impeccable/scripts/context.mjs` once per UI session.
- **Documentation lookup:** `./.agents/skills/find-docs/SKILL.md` (Context7 CLI `npx ctx7@latest library|docs`); Context7 MCP is configured in `opencode.json` + `.mcp.json`.
- **Security & hardening:** `./.agents/skills/security-and-hardening/SKILL.md` — use for input handling, auth, secrets, third-party integrations (keys, webhooks).
- **Orca CLI (remote ops):** Cline built-in; see its skill before invoking.

`skills-lock.json` at repo root records the pinned source/path of every skill.

### Using Impeccable in Cline (VS Code)

Impeccable is vendored at `.cursor/skills/impeccable/` (update with `pnpm skills:update`) and is driven agent-side like any other skill — Cline has no hook/slash-command registration for it:

1. **Once per UI session:** run `node .cursor/skills/impeccable/scripts/context.mjs --target <path>`. It validates PRODUCT.md/DESIGN.md and emits directives; follow them, don't rerun.
2. **Commands:** for `/impeccable <command>` (init, audit, critique, polish, …), load the matching `reference/<command>.md` playbook and follow it.
3. **Detector:** after UI edits run the manual pass (the auto-hook is Cursor/Claude Code/Codex-only): `node .cursor/skills/impeccable/scripts/detect.mjs <changed files>`, or `pnpm ui:detect` for the whole `apps/web/src` (also runs in CI).
4. **CLI (harness-free):** `npx impeccable detect <path|url>` — URL scans use puppeteer (already a devDependency). 
5. **`live` browser mode** needs browser automation (e.g. Playwright MCP) — not installed; ask before adding.

- `/architect` — before any complex feature. Think before building.
- `/brainstorming` – before any new feature or UI. Explore requirements & design.
- `/writing-plans` – before implementing complex features. Create step-by-step specs → save under `docs/superpowers/plans/`.
- `/executing-plans` – when executing a step-by-step implementation plan.
- `/test-driven-development` – active from Phase 0 (Vitest wired). Use for API and libs/shared logic.
- `/systematic-debugging` – when facing bugs or test failures. Find root cause first.
- `/verification-before-completion` – before marking task complete. Test, build, and validate.
- `/feature-review` – the custom 3-layer review. Run before demo or when something feels off.
- `/recover` — when something breaks after one failed correction.
- `/remember save` — end of session **and always before a git commit** (writes `memory.md` — local-only, gitignored, never committed). `/remember restore` — automatically at the start of every new session (see Session start), unless the user says not to restore.
- `/task-observer` – optional session watcher for skill improvement observations.
- `/imprint` — after any new UI component. Capture patterns for `context/ui-registry.md`.
- `/impeccable <command>` – design guidance for frontend work (`init`, `audit`, `critique`, `polish`).
- `orca-cli` (Orca remote management) — use for remote ops/deploys; see its skill before invoking.

# Stack Overview

## What is CostGuard AI?

A personal AI-token & SaaS-subscription budget tracker: a live Angular dashboard, a Telegram Mini App, and a grammY bot that alerts before budgets break. See `context/project-brief.md`.

## Stack (locked)

| Layer    | Tool                                                   | Purpose                                            |
| -------- | ------------------------------------------------------ | -------------------------------------------------- |
| Monorepo | pnpm + Turborepo                                       | Workspaces + pipelines                             |
| Web      | Angular 22 (zoneless, signals) + Tailwind v4           | Dashboard + Mini App                               |
| API      | NestJS 12 (ESM) + zod                                  | REST + WS + bot webhook (+ GraphQL read BFF — planned) |
| DB       | PostgreSQL 17 + Drizzle ORM                            | Schema + migrations                                |
| Telegram | @telegram-apps/sdk 3.x + grammY                        | Mini App + Bot                                     |
| Jobs     | Redis + BullMQ (05a implemented for usage-sync)        | job queue / retry / delayed / distributed lock / shared rate-limit store |
| Delivery | Docker (compose dev/prod) + k8s manifests + GH Actions | Local → prod-like → optional k3s                   |
| Cloud    | AWS subset + Terraform + LocalStack (planned 18–19)    | S3 backups/CSV, SSM secrets, OIDC IAM, ECR images  |

_(planned)_ = owner-approved tech additions recorded 2026-12-21, not implemented yet — see `context/architecture.md` and `context/build-plan.md` (14a, 19; 05a Redis + BullMQ usage-sync is implemented, item 12 hardens budget-check/alert-delivery).

## Critical Rules

### Backend (Nest 12)

- ESM only; relative imports carry `.js`; no CJS interop.
- Every feature is a module (controller/service/dto/spec); global `ZodValidationPipe`.
- Auth: JWT httpOnly cookie; Telegram `initData` validated server-side (HMAC). Never trust client.

### OpenRouter ingest

- `GET /api/v1/key` returns cumulative `usage` (USD); sync = snapshot deltas; always idempotent (`dedupe_hash`).

### Money

- µUSD integers in app code; `numeric(18,6)` in DB; formatting only in `libs/shared`.

### Telegram

- Mini App auth via `/telegram/auth` endpoint; never read bot token client-side.

## Important Notes

- Personal/portfolio product: **no billing/plans** — do not introduce Stripe or pricing gates.
- Compose (dev: PG + Redis; prod: real images + Caddy) is the guaranteed path; k8s manifests are validated (kubeconform) and optionally run via k3d/k3s.
- Prefer official docs over training data (APIs change — see `library-docs.md`; use Context7 MCP or the `find-docs` skill for current API details).
