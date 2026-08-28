# Memory — CostGuard AI session log

Last updated: 2026-08-28

## What was built

- **Session 0 (plan):** analyzed `S:\web\chatbot-builder` exemplar (AGENTS.md, context/, PRODUCT.md, DESIGN.md, memory.md, skills-lock); validated latest stable versions via npm registry (Angular 22.1, NestJS 12, Drizzle ORM 0.45, @telegram-apps/sdk 3.11.x, Tailwind 4.3, Vitest 4.1); produced monorepo blueprint, Drizzle schema, .clinerules spec, phase roadmap (0–7). Clarifying answers locked: hybrid auth, OpenRouter-first ingest, pnpm+Turborepo, personal tool (no billing), no live K8s (k3s/k3d optional showcase).
- **Session 1 (act — Phase 0 done):** context scaffold (`.gitignore`, `.env.example`, `PRODUCT.md`, `context/*` full set, `AGENTS.md`, `.clinerules`, `skills-lock.json`, `memory.md`) **and full monorepo scaffold**:
  - pnpm workspace + Turborepo; `apps/web` Angular 22 (zoneless via `provideZonelessChangeDetection`, standalone, Tailwind v4 `@theme` tokens "The Precise Ledger"); `apps/api` NestJS 12 ESM (health/meta endpoints, Swagger at `/docs`, global prefix `api/v1`, CORS, zod DTOs live in `libs/shared`); `libs/shared` framework-free (zod schemas, `money.ts` µUSD, `forecast.ts` regression projection, enums) — all with Vitest 4 unit tests.
  - Drizzle schema (6 tables), `drizzle-kit` config, generated+applied migration `0000_tough_zuras.sql`, seed (demo user, 120 usage rows, 3 subscriptions, 1 budget).
  - Docker: `infra/docker/compose.yml` (Postgres 17 on host **5433** + optional pgAdmin on `tools` profile). CI: `.github/workflows/ci.yml` (install → lint → typecheck → test → build).
  - Verified: `pnpm build` 3/3, `pnpm test` 23/23, `pnpm typecheck`, `pnpm lint` 0 errors, API smoke (`/health` ok, `/docs` 200).
- Verified env: Node v26.3.0, npm 11.16, pnpm 11.24.0 (installed globally), Docker 27.5 + Compose v2.32, kubectl 1.31, gh 2.98.

## Problems solved (Session 1)

- pnpm 11.24 **renamed build-approval config**: `onlyBuiltDependencies` is dead; use `allowBuilds: <pkg>: true` in `pnpm-workspace.yaml`. pnpm auto-appends an invalid hint block on failed runs — dedupe manually.
- `@telegram-apps/server` does NOT exist → server-side initData validation is done by **`@telegram-apps/init-data-node`** (^2.0.10).
- `@nestjs/swagger@11.x` targets Nest 11 and breaks Vitest ESM resolution (`@nestjs/common/interfaces.js` missing in Nest 12 layout) → must use **`@nestjs/swagger@^12`**.
- Git-Bash wraps `node` in `winpty` → background servers die with "stdin is not a tty". Workaround: `command node dist/main.js … &` (or run in foreground).
- Angular 22 CLI: `ng typecheck` doesn't exist; web `typecheck` task = `ng build --configuration development`.
- Port 5432 already in use on this machine → local Postgres mapped to **5433**.
- Root package.json must be strict JSON for the Angular CLI (no YAML-style keys).
- `drizzle-kit`/`tsx` run from `apps/api` cwd → root `.env` loaded explicitly via `process.loadEnvFile(fileURLToPath(new URL('../../../../.env', import.meta.url)))` in `db/client.ts` + `main.ts`.

## Session 2 — stack re-verification (2026-08-28)

- User updated **Docker Desktop**: client+server now **29.7.2** (was 27.5.1), **Compose v5.4.0** (was v2.32.4). kubectl client now v1.36.1.
- Docker Desktop update had **stopped `costguard-postgres`** — restarted via `docker compose -f infra/docker/compose.yml up -d postgres`. Data volume survived: 1 user / 3 subs / 120 usage / 1 budget confirmed.
- Postgres image now **17.11** (17-alpine auto-pulled latest 17.x minor). Still mapped to host **5433** (5432 is occupied on this machine).
- Full dependency table re-verified from `pnpm-lock.yaml` — all within declared ranges: Angular 22.1.4, NestJS 12.0.1, @nestjs/swagger 12.0.1, drizzle-orm 0.45.2 / drizzle-kit 0.31.10, tailwindcss 4.3.3, vitest 4.1.11, zod 4.4.3, grammy 1.46.0, @telegram-apps/sdk 3.11.8, init-data-node 2.0.10, TS 6.0.3, turbo 2.10.12, oxlint 1.80.0.
- Temporary diagnostic `scripts/versions.cjs` created for lockfile parsing → **removed** at user request. Note: `require('./package.json')` doesn't resolve through pnpm's virtual store; lockfile grep/awk or `node -e` with `@...` imports is the reliable route.
- `/remember` skill is **not installed** in this Cline environment (available: computer-use, find-skills, insforge*, orca-cli, orchestration) — memory saving is done by editing `memory.md` directly. `memory.md` stays gitignored (personal artifact convention per the DocuChat exemplar).

## Session 3 — vendored AI-dev tooling + git visibility (2026-08-28)

- **User decision:** for this project (unlike the public-cleanup of chatbot-builder) the AI-development files are deliberately **committed to git**: `memory.md`, `skills-lock.json`, `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/`, `.cursor/`, `.impeccable/`, `skill-observations/`, `skill-updates/`.
- Copied from the chatbot-builder working tree (which still had the pre-cleanup files on disk):
  - `.agents/skills/*` — full superpowers/JS-Mastery suite (architect, brainstorming, writing-plans, executing-plans, test-driven-development, systematic-debugging, verification-before-completion, feature-review, recover, remember, imprint, using-superpowers, tailwind-best-practices, tailwind-css, tailwind-css-patterns, tailwind-utility-classes).
  - `.claude/skills/task-observer/` (SKILL.md, USER-GUIDE.md, LICENSE.txt, references/).
  - `.cursor/skills/impeccable/` (SKILL.md v4.0.4, reference/*, scripts/* incl. context.mjs + hook-before-edit.mjs) + `.cursor/hooks.json` + `.cursor/rules/memory-before-commit.mdc`.
  - Fresh `skill-observations/` (with archive/) and `skill-updates/` (empty — rebuilt per-session from here on).
- Created `CLAUDE.md` = `@AGENTS.md` include (same pattern chatbot-builder used at b48a335).
- `skills-lock.json` rewritten: all skills marked `sourceType: "local"` with the exact vendored `skillPath`; added the 4 tailwind-* skills.
- `.gitignore`: removed the blanket ignore of memory/skills; added the impeccable ephemeral-output ignore block (shared artifacts like design.json stay tracked); ignores `skill-observations/**/*.bak*` + `last-review-date.txt` only.
- Verified hooks.json references exist; no nested .gitignore blocks in copied dirs.

## Post-commit — Cline compatibility assessment (same session)

- Verified `context.mjs` runs cleanly in-repo: correctly detects the monorepo (api/web/shared), reads PRODUCT.md, and now reports `INCUMBENT_WORLD_UNDOCUMENTED` (DESIGN.md missing) after fixing the Platform field.
- **PRODUCT.md Platform fixed** → `web` (was `web + telegram-mini-app + telegram-bot`, which impeccable's validator rejects; mini-app/bot are surfaces, not a design platform).
- **task-observer** is runtime-agnostic (instructions + markdown files). Bootstrapped its required files: `skill-observations/log.md`, `cross-cutting-principles.md`, `last-review-date.txt` (=`never`). Added session-start activation to `AGENTS.md` §2 and `.clinerules` §2.4 so Cline actually follows it (this is the skill's recommended "CLAUDE.md instruction" activation path).
- **impeccable** gaps under VS Code + Cline:
  - ✅ Context loader, static `detect.mjs` file scanning, all reference playbooks, pin.mjs — run fine (plain Node; no harness APIs).
  - ⚠️ Automatic hook after UI edits — impeccable supports Claude Code / Codex / Cursor / Copilot hooks, **not Cline**. Graceful path is built-in: context.mjs emits `MANUAL_DETECTOR_REQUIRED` → run `node .cursor/skills/impeccable/scripts/detect.mjs <file>` once at end of UI work. (Could optionally wire Cline settings.json hooks as an equivalent.)
  - ⚠️ `live` browser-iteration mode needs browser automation (Puppeteer/Playwright). Cline has no built-in browser tool → would need a Playwright/Puppeteer MCP server (or the computer-use skill).
  - ⚠️ Vendored skills are NOT registered as Cline slash commands (runtime shows only built-ins + MCP skills); they operate as agent-loaded instructions + scripts, which is exactly how impeccable is designed to be driven.
- Impeccable reports v4.1.1 available (installed 4.0.4) — surface once to user per its own directive; `npx impeccable update` pending user consent.

## Session 4 — impeccable upstream + Cline wiring (2026-08-28)

- User pointed to upstream repo: **github.com/pbakaus/impeccable** (design-skill + harness-free CLI; 23 commands, 59 detectors, `npx impeccable install|update|link|detect|ignores`).
- Ran `echo n | npx --yes impeccable@latest install` (interactive wizard defaulted to project install):
  - **Updated `.cursor/skills/impeccable` → v4.1.1** (62 files modified; `scripts/live/ui-core.mjs` deleted → replaced by `ui-surfaces.mjs`).
  - **New harness copies/hooks installed:** `.agents/skills/impeccable/` (Codex), `.claude/skills/impeccable/` + `.claude/settings.local.json` (Claude Code PostToolUse+Stop hooks), `.codex/` (hooks.json), `.cursor/agents/` (Cursor subagents). Cline is NOT a supported harness — no hook for us.
- **Cline integration decided (agent-driven, the designed fallback):**
  - Added `impeccable@^3.6.0` as root devDependency + scripts `ui:detect` / `ui:detect:json` / `skills:update`.
  - Verified `pnpm ui:detect` runs on `apps/web/src` → **clean, exit 0** (current UI passes all 59 rules).
  - Added **CI step** "UI design detection" (`pnpm ui:detect`) to `.github/workflows/ci.yml`.
  - Documented the Cline workflow in `AGENTS.md` ("Using Impeccable in Cline") + `.clinerules` §6: `context.mjs` once/session, `reference/<command>.md` playbooks, manual `detect.mjs` / `pnpm ui:detect` after UI edits, CLI for paths/URLs.
- **Toolchain notes:** `npx impeccable install` peels `puppeteer` (optional dep for URL scans) → added `'puppeteer': true` to `allowBuilds` in `pnpm-workspace.yaml` (Chromium now cached in `~/.cache/puppeteer`). pnpm 11.24 also auto-appended a `minimumReleaseAgeExclude` block for `@nestjs/swagger@12.0.1` — left as-is.
- Result: impeccable usable in VS Code + Cline = **skill-as-instructions + node scripts via run_commands + CLI detector (incl. CI)**. `live` browser mode needs Playwright MCP (not installed; ask first).

## Decisions made

- **Money = integer micro-dollars (µUSD, bigint)** everywhere in the app; never float for money. `numeric(18,6)` in Postgres via Drizzle `numeric` mapped to string; code keeps µUSD integers.
- **OpenRouter ingest** = snapshot-delta of `GET /api/v1/key` `usage` (+ `usage_daily/weekly/monthly` for parity checks) with dedupe_hash per sync; manual entry also supported.
- **Auth**: NestJS local email/password JWT in httpOnly cookie; Telegram Mini App authenticates via server-side `initData` validation; optional link between telegram_user_id and web account.
- **Testing = Vitest 4 across the monorepo** (works with ESM NestJS 12 + Angular component tests).
- **Bot = grammY** (TS-first, webhook + long polling). Mini App via `@telegram-apps/sdk` 3.11.
- **Design:** dark-first "The Precise Ledger" — cool slate → emerald accent; Inter UI + JetBrains Mono tabular numbers.
- **Deploy tiers:** dev = compose (PG only, apps run native); prod-like testing = compose.prod.yml with real images; production = single VPS Docker Compose + Caddy; optional k3s via k3d (local) / k3s (VPS) for portfolio.

## Problems solved

- npm registry pages (npmjs.com) 403 on fetch → used `registry.npmjs.org/<pkg>/latest` JSON endpoint.
- pnpm was not installed on this machine → `npm install -g pnpm` (11.24.0).
- Git-Bash `dir` quirks → used `ls`/relative bash syntax.

## Current state

- **Phase 0 complete and verified** (workspace + DB). Working tree about to receive the initial git commit.
- Repo has no upstream yet; local `main` branch only. GitHub remote to be added when the user decides on visibility.

## Next session starts with

- **Phase 1 — 02 Auth API**: NestJS auth module (register/login/me/logout, argon2id + JWT httpOnly cookie, `JwtAuthGuard`, `ZodValidationPipe` global usage), then 03 web shell + 04 Telegram Mini App shell.
- Remember: postgres is on host **5433**; start with `docker compose -f infra/docker/compose.yml up -d postgres`.

## Open questions

- None blocking. OpenAI/Anthropic auto-sync deferred intentionally (manual entry only, Phase 2+).

---