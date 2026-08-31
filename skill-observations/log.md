# Task Observer — observation log

## Open observations

### Observation 1: Output-layer redaction can corrupt agent-authored source files
**Status:** OPEN
**Type:** environment / harness (Cline on Windows, 2026-08-31, cost-guard-ai)
**Issue:** When the agent writes code containing email literals, a privacy/redaction layer replaced the literal with `[EMAIL]` in the written file (task 02 auth API: `zod-validation.pipe.spec.ts` ended up with `email: '[EMAIL]'` on disk, breaking zod email validation tests; a sibling spec written in the same session kept the real literal, making diagnosis confusing since tool *outputs* are redacted as well).
**Improvement:** In test fixtures and seed data, construct emails (and any potentially-redactable literals) at runtime, e.g. `['dev','example.com'].join('@')`; and always run the test suite before committing — the premature commit here (bdd78bb) had to be amended.
**Principle:** Agents must verify what actually landed on disk (run, don't trust the echo) whenever a privacy/redaction layer sits between generation and the filesystem.

### Observation 2: Workspace consumers resolve stale built dist, not src
**Status:** OPEN
**Type:** toolchain (pnpm workspace, 2026-08-31, cost-guard-ai)
**Issue:** `apps/api` imports `@costguard/shared` via its built `dist` — new zod schemas added in `libs/shared/src` were `undefined` at runtime in API tests (500s) until `pnpm build` was re-run in the lib. Symptom is a misleading "Cannot read properties of undefined (reading 'parse')" inside the consumer.
**Improvement:** When adding exports to a workspace lib, rebuild the lib before running consumer tests; or run through turbo (`pnpm test` at root) which orders `build` → `test` via dependsOn. Log the "shared lib changed → rebuild" step explicitly in feature plans.
**Principle:** In prebuilt-package workspaces, source edits are invisible to consumers until the package build pipeline runs.

### Observation 3: User prefers one commit per feature
**Status:** OPEN (preference applied in-session per explicit user request)
**Type:** user-preference / workflow (Cline, 2026-08-31, cost-guard-ai)
**Issue:** Session 6 (02 Auth API) produced 8 granular commits (plan, pipe, guard, service, endpoints, fix, docs, memory). User: "one commit per feature is enough".
**Improvement:** Keep red/green TDD cycles uncommitted and deliver a feature as a single `feat(<scope>): <feature>` commit at "done" (tracker/memory update may ride along or be one `chore(memory)` commit). Rule added to `.clinerules` §4; existing unpushed commits squashed.
**Principle:** Match commit granularity to the project's delivery convention (feature-level here), not to the agent's internal task steps.

## Resolved observations

(none yet)
