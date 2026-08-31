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

### Observation 4: Angular input() signals are not callable in type positions — export domain types instead
**Status:** OPEN
**Type:** framework (Angular 22, 2026-08-31, cost-guard-ai)
**Issue:** In component specs, `Parameters<CgFoo['someInput']>[0]` fails to compile: `input.required<T>()` returns an `InputSignal`, which is only callable inside templates/type-checked bindings — as a plain TS type it has no usable call signature, so `Parameters<…>` resolves to a 0-length tuple ("Tuple type '[]' of length '0' has no element at index '0'").
**Improvement:** Export the domain types (`AlertTickerItem`, `CgBadgeTone`, `CgChartBar`, …) next to the component and type spec helpers with those; never extract input types via `Parameters<>`. Also: static `class="…"` merges with `[class]` bindings (Ivy), but CSS text transforms (`uppercase`) do NOT change `textContent` — assert on the class, not the rendered casing.
**Principle:** Prefer explicit exported types over compiler gymnastics when a framework type is opaque.

### Observation 5: TestBed.overrideProvider after instantiation fails — use mock holder objects
**Status:** OPEN
**Type:** testing (Angular 22 + Vitest, 2026-08-31, cost-guard-ai)
**Issue:** `TestBed.overrideProvider(...)` throws "Cannot override provider when the test module has already been instantiated"; reassigning a `let mockFn = vi.fn()` captured in `useValue: { fn: mockFn }` also silently keeps the old reference, so the swapped implementation never runs.
**Improvement:** Share a holder object across the describe block (`const authMock = { login: vi.fn() }` → `useValue: authMock`) and swap individual methods per test (`authMock.login = vi.fn()...`). For services that navigate on logout, guard `router.navigateByUrl` in try/catch or provide a dummy route in the test router.
**Principle:** Mock identity captured at provider-creation time is frozen — mutate the captured object, not the variable.

### Observation 6: Privacy-redaction layer also rewrites tool DISPLAY output, not just files
**Status:** OPEN
**Type:** environment / harness (Cline on Windows, 2026-08-31, cost-guard-ai)
**Issue:** While writing `apps/web/src/app/telegram/telegram.service.spec.ts`, `read_files` displayed `auth_date=[PHONE]` for a line whose on-disk bytes actually contained the numeric literal (`auth_date=1756000000` — verified with a boolean regex probe via `node -e`). The display-layer redaction made the file look corrupted when it was not, and cost a wasted edit attempt (editor "text not found" because old_text was built from the redacted display).
**Improvement:** When a written literal looks redacted in tool output, verify the disk content with a probe that does not print the literal (e.g. `node -e "...console.log(/regex/.test(s), s.includes('PLACEHOLDER'))"`) before attempting repairs; prefer runtime-constructed values for sensitive-shaped literals in files (extends observation #1).
**Principle:** Treat every tool output as potentially redacted — verify on-disk state with non-printing boolean probes before editing or concluding corruption.

### Observation 7: Entire CSS pipeline was dead for two sessions — no gate looked at emitted output
**Status:** OPEN
**Type:** toolchain / verification (Angular 22 + Tailwind v4, pnpm monorepo, 2026-08-31, cost-guard-ai)
**Issue:** `apps/web` rendered completely unstyled in the browser from Session 7 onward: Angular's build ignored `postcss.config.mjs` (its PostCSS config discovery wants `.postcssrc.json`), so `@import 'tailwindcss'` was inlined as raw CSS with literal `@tailwind utilities;` directives — zero utilities generated. No gate caught it: component tests assert class names (not computed styles), `ui:detect` is static source analysis, builds and tests pass regardless, and "verify visually" was claimed in session notes but never actually performed (no browser tooling).
**Improvement:** (1) For Angular + Tailwind v4 use `.postcssrc.json` at the app root, never `postcss.config.mjs`. (2) Add an emitted-output probe to CI after `pnpm build`: the built stylesheet must contain compiled utilities (`.flex`, a token class) and no raw `@tailwind` directives — done in `.github/scripts/stylesheet-probe.mjs`, validated both ways. (3) Treat "verified visually" as unverified until a browser screenshot or user confirmation exists; in session notes, distinguish agent-executed checks from user-attended ones.
**Principle:** Gates that only inspect inputs (source/tests) cannot detect output-layer pipeline failures — assert on the build artifact itself.

### Observation 8: Inline `node -e` code in YAML is fragile across shell/redaction layers — use script files
**Status:** OPEN
**Type:** environment / harness (GitHub Actions + Windows dev, 2026-08-31, cost-guard-ai)
**Issue:** Embedding a Node probe as an inline `node -e "…"` heredoc inside `ci.yml` cost multiple correction cycles: regex backslashes were doubled by an editing pass (silent regex semantic change — `\.` → matching any char), and validating the snippet locally through PowerShell wrappers kept mangling/losing stderr. The negative path initially reported `pass` because a validator artifact (two `.css` files in dir, `find()` picked the good one) masked the failure.
**Improvement:** Put CI probe logic in a committed script file (`node .github/scripts/<probe>.mjs`) and prefer string ops (`includes`) over regex escapes in cross-layer snippets. Validate guards in BOTH directions (good output → pass, seeded-bad output → fail) with a throwaway harness that reports a single summary line, and clean up injected fixtures inside the same script.
**Principle:** Cross-boundary snippets (YAML→shell→JS) multiply escaping layers — move logic into files where only one layer exists, and always test a guard's failure mode, not just its success mode.

### Observation 9: Test dispatched a synthetic submit event instead of clicking the real button — CgButton forced type="button" and broke form submission
**Status:** OPEN
**Type:** testing / Angular (2026-08-31, cost-guard-ai)
**Issue:** `CgButton`'s host config hard-coded `type: 'button'`, so the login page's button no longer submitted its form — the `(submit)` handler never fired and login was completely dead in the browser, while `login.spec.ts` stayed green because it dispatched `new Event('submit')` directly on the `<form>`, bypassing the button entirely. Found only via a real-browser probe (puppeteer).
**Improvement:** (1) Attribute components that bind global attributes (e.g. `type`) must expose them as inputs with safe defaults, not hard-code them. (2) Form tests must click the actual submit button (real activation path), not dispatch synthetic events. (3) `ui:detect`/component tests cannot verify interactive wiring — keep a lightweight real-browser e2e (puppeteer is already available via impeccable) for critical flows like auth.
**Principle:** A test that bypasses the element the user actually interacts with verifies the handler, not the feature.

### Observation 10: `pnpm --filter`-style dev-server tasks exceed the 30s command budget — start detached, poll separately
**Status:** OPEN
**Type:** environment / harness (Cline on Windows, 2026-08-31, cost-guard-ai)
**Issue:** Starting `ng serve` and waiting for readiness inside one shell command hit the 30s harness timeout, killing the whole tree; a retry that started servers detached survived but puppeteer could not be imported from the repo root (pnpm strict layout, transitive dep of impeccable), and a CORS block on a non-4200 dev port looked like a product failure until traced.
**Improvement:** For browser e2e: start servers with `Start-Process` (detached) in one short command; poll readiness in a second; resolve transitive tools via `createRequire('<pnpm-home>/<pkg>/package.json')`; when serving on a non-default port, restart the API with `PUBLIC_WEB_URL` overridden (loadEnvFile does not override existing env); kill by `Get-NetTCPConnection -LocalPort …` and delete probe scripts in the same session.
**Principle:** Long-running verification targets need detached setup + short polling steps, and environment mismatches (ports, origins) must be ruled out before blaming the code.

### Observation 11: /auth/me returned the JWT payload shape, not the session user — hard refresh logged users out
**Status:** OPEN
**Type:** API contract / Angular (2026-08-31, cost-guard-ai)
**Issue:** `JwtAuthGuard` sets `req.user` from the JWT payload (`{ id, email }`), and `AuthController.me()` returned that object as-is. The web client's `AuthService.me()` zod-parses the response with the shared `authUserSchema`, which requires `currency` and `timezone` — so on session restore (hard refresh) the parse threw, `catchError(() => of(null))` swallowed it, and the guard bounced the user to /login while the httpOnly cookie stayed valid. Invisible in tests: the controller spec asserted the wrong shape (`{ id, email }`), and the swallowed error left the console clean.
**Improvement:** (1) Endpoints whose consumers zod-validate against shared schemas must be contract-tested against those schemas, not just HTTP status — the spec asserted the buggy shape, cementing it. (2) Guard-built identities are claims, not users: resolve the full user from the DB where the client contract requires it. (3) `catchError(() => of(null))` in session-restore paths hides contract drift — consider logging unexpected (non-401) errors before mapping to null.
**Principle:** A silent mapper between two contracts is the most dangerous line of code in a client-server app — test the shape, not just the status code.

### Observation 12: Template called a string property as a function — broke six placeholder pages, invisible to all gates
**Status:** OPEN
**Type:** framework / verification (Angular 22, 2026-08-31, cost-guard-ai)
**Issue:** `placeholder.ts` bound `[title]="'Wiring in ' + phase()"` while `phase` is a plain string property → `TypeError: ctx.phase is not a function` at runtime; all six placeholder pages (dashboard Usage/Subscriptions/Budgets/Settings + telegram Budgets/Settings) rendered without their title/message and logged a console error. Found only by a real-browser QA sweep. `strictTemplates` is not enabled, so the type error in the template was invisible at compile time; no spec covered the placeholder; and Chrome's console error was user-reported, not gate-reported.
**Improvement:** (1) Enable `strictTemplates` in the web tsconfig — it turns exactly this class of bug into a compile error. (2) Routed components with route-data contracts need a routed spec (navigateByUrl through a host outlet). (3) Real-browser sweeps (puppeteer) belong in the pre-signoff routine for every user-visible page, including "boring" placeholder pages.
**Principle:** TypeScript checks `.ts` files; anything a template can get wrong needs either strictTemplates or a test that renders the route.

### Observation 13: HttpClient error messages were dropped in favor of generic fallback copy
**Status:** OPEN
**Type:** UX / error handling (Angular 22, 2026-08-31, cost-guard-ai)
**Issue:** `LoginPage`'s catch did `err instanceof Error ? err.message : 'Sign-in failed. Try again.'` — but HttpClient rejects with `HttpErrorResponse`, which is not an `Error` instance; the API's precise message ("Invalid email or password") was discarded and users saw generic copy. Caught by an e2e assertion expecting the API message.
**Improvement:** Surface `err.error?.message` (parsed body) first, then `Error.message`, then the fallback. Unit tests should mock the real rejection shape (`{ error: { message } }`), not `new Error(...)` — the old mock matched the buggy code path and passed.
**Principle:** Mock the failure shape the HTTP layer actually produces, or your error-handling tests prove nothing about error handling.

## Resolved observations

(none yet)


