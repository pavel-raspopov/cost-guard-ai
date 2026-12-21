---
name: verification-before-completion
description: Use when about to claim work is complete, fixed, or passing, before committing or creating PRs - requires running verification commands and confirming output before making any success claims; evidence before assertions always
---

# Verification Before Completion

## Overview

Claiming work is complete without verification is dishonesty, not efficiency.

**Core principle:** Evidence before claims, always.

**Violating the letter of this rule is violating the spirit of this rule.**

## The Iron Law

```
NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE
```

If you haven't run the verification command in this message, you cannot claim it passes.

## The Gate Function

```
BEFORE claiming any status or expressing satisfaction:

1. IDENTIFY: What command proves this claim?
2. RUN: Execute the FULL command (fresh, complete)
3. READ: Full output, check exit code, count failures
4. VERIFY: Does output confirm the claim?
   - If NO: State actual status with evidence
   - If YES: State claim WITH evidence
5. ONLY THEN: Make the claim

Skip any step = lying, not verifying
```

## Common Failures

| Claim | Requires | Not Sufficient |
|-------|----------|----------------|
| Tests pass | Test command output: 0 failures | Previous run, "should pass" |
| Linter clean | Linter output: 0 errors | Partial check, extrapolation |
| Build succeeds | Build command: exit 0 | Linter passing, logs look good |
| Bug fixed | Test original symptom: passes | Code changed, assumed fixed |
| Regression test works | Red-green cycle verified | Test passes once |
| Agent completed | VCS diff shows changes | Agent reports "success" |
| Requirements met | Line-by-line checklist | Tests passing |
| Workspace lib change works | Consumer tests pass after rebuilding the lib (root pipeline) | Stale built `dist` |
| Contract shape | Response parsed with the shared schema on disk / in test | Tool display output, HTTP 200 alone |

## Red Flags - STOP

- Using "should", "probably", "seems to"
- Expressing satisfaction before verification ("Great!", "Perfect!", "Done!", etc.)
- About to commit/push/PR without verification
- Trusting agent success reports
- Relying on partial verification
- Thinking "just this once"
- Tired and wanting work over
- **ANY wording implying success without having run verification**

## Rationalization Prevention

| Excuse | Reality |
|--------|---------|
| "Should work now" | RUN the verification |
| "I'm confident" | Confidence ≠ evidence |
| "Just this once" | No exceptions |
| "Linter passed" | Linter ≠ compiler |
| "Agent said success" | Verify independently |
| "I'm tired" | Exhaustion ≠ excuse |
| "Partial check is enough" | Partial proves nothing |
| "Different words so rule doesn't apply" | Spirit over letter |

## Key Patterns

**Tests:**
```
✅ [Run test command] [See: 34/34 pass] "All tests pass"
❌ "Should pass now" / "Looks correct"
```

**Regression tests (TDD Red-Green):**
```
✅ Write → Run (pass) → Revert fix → Run (MUST FAIL) → Restore → Run (pass)
❌ "I've written a regression test" (without red-green verification)
```

**Contract shape:**
```
✅ [Parse response with the client's shared schema] [Shape matches] "Contract holds"
❌ "Endpoint returns 200" (a guard-built `{ id, email }` claims object fails the client schema)
```

**Build:**
```
✅ [Run build] [See: exit 0] "Build passes"
❌ "Linter passed" (linter doesn't check compilation)
```

**Requirements:**
```
✅ Re-read plan → Create checklist → Verify each → Report gaps or completion
❌ "Tests pass, phase complete"
```

**Agent delegation:**
```
✅ Agent reports success → Check VCS diff → Verify changes → Report actual state
❌ Trust agent report
```

## Why This Matters

From 24 failure memories:
- your human partner said "I don't believe you" - trust broken
- Undefined functions shipped - would crash
- Missing requirements shipped - incomplete features
- Time wasted on false completion → redirect → rework
- Violates: "Honesty is a core value. If you lie, you'll be replaced."

## Live Verification (real browser) — mandatory for user-visible features

Unit tests, typecheck and lint verify layers **in isolation**. The bugs that
reach users live in the seams between layers. This repo learned that the hard
way: a dead CSS pipeline, a submit button that couldn't submit, an `/auth/me`
response that failed the client's zod parse, and placeholder pages that threw
at runtime — all invisible to green tests. For any feature with a user-visible
surface, climb the full ladder before claiming "done":

**The verification ladder:**
1. **Unit/component tests** — logic in isolation (already the norm). Keep
   `strictTemplates` (`angularCompilerOptions.strict`) ON — template type
   errors are compile errors; route-data components need a routed spec. After
   changing a monorepo workspace lib, rebuild it before consumer tests —
   consumers resolve built `dist`, not `src` (root turbo pipelines order
   build → test).
2. **Contract tests** — API responses asserted against the *shared zod schema*
   the client parses with (not just HTTP status codes; a 200 whose body fails
   the schema parse is a contract bug). Guard-built identities are claims, not
   users: resolve the full record from the DB where the client contract
   requires it. Never let `catchError(() => of(null))` swallow unexpected
   (non-401) errors — log before mapping to null. HTTP error mocks must
   use the real rejection shape (`HttpErrorResponse` body on `.error`), never
   `new Error(...)`; UI surfaces the API message first (`err.error?.message`
   → `Error.message` → fallback). Form tests must click the real submit
   button, not dispatch synthetic events.
3. **Artifact probes** — after build, assert on the *emitted output*, not the
   inputs (see `.github/scripts/stylesheet-probe.mjs` for the pattern: compiled
   utilities present, no raw directives). Probe logic lives in a committed
   script file, never inline `node -e` in YAML (escaping layers mangle it);
   validate the probe in both directions — good output passes, seeded-bad
   output fails.
4. **Live run** — drive the real UI in headless Chromium (puppeteer is
   available via impeccable's toolchain; Chromium is cached) through the
   feature's happy path AND at least one unhappy path:
   - click the real elements the user clicks;
   - assert DOM outcomes (navigation, visible alerts, rendered text);
   - sweep the browser console — zero unexpected errors (expected probes, e.g.
     the auth guard's 401 restore while logged out, are documented exclusions);
   - verify persistence interactions (reload keeps state) where applicable;
   - sweep every user-visible page, including "boring" placeholder pages.

**Honesty rules:**
- "Verified visually" may only be claimed from an *executed* browser session
  or explicit user confirmation — never assumed from green tests.
- Distinguish agent-executed checks from user-attended checks in session notes.
- Long-running verification targets need detached setup + short polling
  steps: start dev servers detached, poll readiness separately; resolve
  transitive tools (e.g. puppeteer) with
  `createRequire('<pnpm-home>/<pkg>/package.json')`; when serving on a
  non-default port, restart the API with `PUBLIC_WEB_URL` overridden (env
  loading does not override existing values); kill by port.

**Verify what landed on disk:**
- If a privacy/redaction layer sits between generation and the filesystem —
  or tool display output looks rewritten — probe the on-disk bytes with
  non-printing boolean checks (e.g. `/regex/.test(s)`) before editing or
  concluding corruption.
- In fixtures and seed data, construct sensitive-shaped literals (emails,
  tokens) at runtime — e.g. `['dev','example.com'].join('@')` — so a
  redaction layer can never corrupt the source file.

## When To Apply

**ALWAYS before:**
- ANY variation of success/completion claims
- ANY expression of satisfaction
- ANY positive statement about work state
- Committing, PR creation, task completion
- Moving to next task
- Delegating to agents

**Rule applies to:**
- Exact phrases
- Paraphrases and synonyms
- Implications of success
- ANY communication suggesting completion/correctness

## The Bottom Line

**No shortcuts for verification.**

Run the command. Read the output. THEN claim the result.

This is non-negotiable.
