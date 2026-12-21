---
name: feature-review
description: The project's custom 3-layer review. After building a feature, verify it matches what was planned, respects the system architecture and design standards, and is ready for production. Reports issues clearly so the developer decides what to fix. Use this (NOT Bugbot or Security Review) when the user types /feature-review, /review, or asks for the project review, 3-layer review, or a review before demo.
---

Building is not done when the code runs. It is done when the code is correct.

AI moves fast. Fast means things get built that work on the surface but drift from the architecture, violate the design system, or miss edge cases that matter. This skill catches those things before they compound into bigger problems.

Run this after every feature. Before you move on.

## What This Skill Does Not Do

It does not fix anything. It reports what it finds and lets the developer decide what matters and what to do about it. Fixing without understanding is how problems get buried, not solved.

---

## Adversarial Mode (always on — default)

Reviews are adversarial by default. **Never trust a claim you can verify.** The tracker, memory, tests, and the implementer's own summary are *hypotheses*, not evidence.

Rules:

1. **Verify claims by execution.** "Tests pass", "smoke worked", "CORS is configured" — re-run, re-probe, re-curl. A claim that was true yesterday can be broken by today's commit.
2. **Hunt for the failure, don't wait for it.** Actively probe the unhappy paths: bad input, missing config, expired data, empty states, duplicate submissions, dead network. A feature that only works on the happy path is a finding, not a pass.
3. **Distrust your own tooling.** Display/redaction layers, caches (turbo, HTTP), and stale builds can fake a pass. Verify on-disk state and live behavior with non-printing probes where output may be filtered.
4. **Attack the seams.** Most real bugs live between components: cookie semantics vs. browser context (e.g. SameSite inside WebViews), cross-origin boundaries, async timing in tests, env vars that are set-but-empty, race conditions on upserts.
5. **Report suspicions honestly with evidence grades.** Label findings as `verified` (reproduced live), `likely` (strong static evidence), or `suspected` (needs a check that wasn't possible). Never present a suspicion as a confirmed bug, and never bury a verified one as a nitpick.

Being adversarial is about evidence, not hostility toward the code: the goal is to find what is *wrong*, prove it, and hand the developer a decision — not to invent problems.

---

## Step 1 — Understand What Should Have Been Built

Before reviewing anything, establish the benchmark.

Read in this order:

- The implementation plan from `/architect` if one exists
- The feature description or task that was given
- Any relevant context files — architecture boundaries, code standards, design rules

If no plan exists, ask the developer to describe what the feature was supposed to do before reviewing. You cannot verify correctness without knowing what correct looks like.

**Single feature (default):** one plan, one feature, this template as written.

**Phase or program review:** when the user asks to review a phase, all progress so far, or several completed items, do not force a single-feature report. Use the build plan and progress tracker as the benchmark. Report each completed item briefly (Layers 1–3), then one cross-cutting summary.

---

## Step 2 — Review in Three Layers

### Layer 1 — Does it match the plan?

Compare what was built against what was planned.

Check:

- Every part of the feature description — is it all there?
- The decisions made during planning — are they reflected in the code?
- The scope — did the implementation stay within bounds or add things that were not asked for?
- Leftover stub copy — search product UI (not docs) for phrases like "not yet", "not connected", "coming soon". A shipped path whose user-facing copy still describes the previous stub is **Important**, even when the new code path works.

Flag anything that was planned but missing. Flag anything that was built but not planned.

### Layer 2 — Does it respect the system?

This is where AI drift most commonly happens. The feature works, but it violates rules that the project depends on.

Check:

- **Architecture boundaries** — does code in the right place own the right responsibilities? No UI logic in API routes. No DB calls in components. Whatever the project's boundaries are — are they respected?
- **Design system** — are the correct tokens, classes, and patterns used? Any hardcoded values that should be variables? Any raw color classes that should use the design system?
- **Code standards** — naming conventions, file organisation, TypeScript strictness, error handling patterns — do they match what the project established?
- **Existing patterns** — does this feature introduce a new pattern when an existing one should have been used?

### Layer 3 — Is it production ready?

Check:

- Error handling — what happens when things go wrong? Are errors caught and handled or does the feature silently fail? Catches that map unexpected errors to `null`/fallback copy hide contract drift — check what is swallowed and whether unexpected (non-401) errors are logged.
- Edge cases — empty states, loading states, missing data — are these handled?
- Console errors — any errors or warnings in the browser or terminal?
- Obvious bugs — anything that would clearly break for a real user?
- Inferred orphans / missing cleanup — a missing API call in source is not proof of a user-visible bug. Confirm against official docs and the path the user actually ran before calling it Important. Prefer an existing delete helper over a new job or trigger.

---

## Step 3 — Report What You Found

After completing all three layers, produce a clear report. Do not bury issues. Do not soften them. Report honestly so the developer can make informed decisions.

```
## Review — [Feature Name]

### Layer 1 — Plan alignment
[PASS / ISSUES FOUND]
[List any gaps between what was planned and what was built]

### Layer 2 — System integrity
[PASS / ISSUES FOUND]
[List any architecture, design, or code standard violations]

### Layer 3 — Production readiness
[PASS / ISSUES FOUND]
[List any error handling gaps, edge cases, or obvious bugs]

### Summary
[X] issues found across [Y] layers.

[If no issues: "No issues found. This feature is ready to ship."]
[If issues: "Resolve the above before moving to the next feature."]
```

---

## Step 4 — Let the Developer Decide

After presenting the report, stop. Do not start fixing. Do not suggest fixes unless the developer asks.

Wait for the developer to:

- Ask you to fix a specific issue
- Tell you an issue is intentional and can be ignored
- Confirm everything is resolved and ready to move on

The developer owns the quality decision. You inform it.

After they triage (keep / skip / Important only / named Minors), that list is the implementation scope. Do not fix remaining Minors "while you are here" unless they block the named work.

---

## Severity Guide

Not all issues are equal. Use this to help the developer prioritise:

**Critical — fix before moving on**

- Architecture boundary violations that will break future features
- Missing error handling that causes silent failures
- Functionality that was planned but completely missing

**Important — fix soon**

- Design system drift that will cause UI inconsistency
- Code standard violations that will compound across the codebase
- Edge cases that a real user will encounter

**Minor — fix when convenient**

- Naming inconsistencies that do not affect behaviour
- Missing optimisations
- Style issues that do not affect the design system

Label each issue with its severity so the developer can triage quickly.

---

## The Standard

The question this skill answers is not "does it work?"

The question is "is it correct?"

Working and correct are not the same thing. A feature can work today and break the project tomorrow. Review exists to catch the difference.
