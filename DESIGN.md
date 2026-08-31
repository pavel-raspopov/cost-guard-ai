---
name: CostGuard AI
description: AI token & SaaS subscription budget tracker — a single precise ledger of spend.
colors:
  bg: "#0b1220"
  surface: "#111a2c"
  surface-2: "#182338"
  surface-3: "#202e47"
  border: "#243252"
  ink: "#e6ecf5"
  ink-2: "#94a3b8"
  ink-3: "#64748b"
  accent: "#10b981"
  accent-strong: "#34d399"
  accent-soft: "#0b2b21"
  warn: "#f59e0b"
  danger: "#f87171"
  ok: "#34d399"
  info: "#38bdf8"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 3vw, 2.5rem)"
    fontWeight: 600
    lineHeight: 1.1
  headline:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    letterSpacing: "0.08em"
  numeric:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
    fontFeature: "tabular-nums"
rounded:
  sm: "8px"
  md: "10px"
  lg: "14px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  3xl: "48px"
components:
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "20px"
---

# Design System: CostGuard AI

> Canonical token source: `context/ui-tokens.md` (dark **and** light values). This file is the
> impeccable-portable mirror; when they disagree, `ui-tokens.md` wins and this file gets updated.
> All values below are the **dark (default)** theme.

## Overview

**Creative North Star: "The Precise Ledger"**

CostGuard AI looks like a good CFO's dashboard: calm, precise, decisive. Cool dark slate surfaces
give a quiet, focused ground; a single emerald accent marks health and action; every number sits in
tabular monospace so columns of micro-dollar amounts align into a readable ledger. Density is
comfortable, not cramped — data-first cards with generous 20px padding, hairline borders instead of
heavy chrome. There are no gradients, no purple "AI" tropes, no neon: money software earns trust
through restraint.

**Key Characteristics:**

- Dark-first (light theme is a full token swap, not an afterthought)
- One accent (emerald) with strict semantic meaning
- All figures in JetBrains Mono with `tabular-nums`
- Hairline `1px` borders + layered ambient shadows; nothing glows
- Compact dashboard headings; the big display scale is landing-page-only

## Colors

A cool slate neutral ramp carries the whole UI; one emerald accent and a small set of semantic
status hues carry all meaning.

### Primary
- **Emerald Ledger Green** (`#10b981`): the single accent — primary actions, brand, "on track" health, chart series, focus rings. Hover emphasis steps up to **Accent Strong** (`#34d399`); thin accent fills use **Accent Soft** (`#0b2b21`).

### Secondary
- **Ledger Amber** (`#f59e0b`): near-threshold warnings (budget crossings, 80%+ progress).
- **Overspend Red** (`#f87171`): overspend, destructive actions, errors. Light theme uses `#dc2626`.
- **Signal Sky** (`#38bdf8`): informational status hints only — sync and Telegram connection states.
- **Positive Delta Green** (`#34d399`): positive deltas; shares the emerald family with the accent.

### Neutral
- **Abyss Slate** (`#0b1220`): page ground (`bg`).
- **Ledger Surface** (`#111a2c`): cards and panels. **Nested Surface** (`#182338`): wells, table stripes. **Active Surface** (`#202e47`): hover/active wells.
- **Hairline Border** (`#243252`): all dividers and card edges.
- **Ink** (`#e6ecf5`) primary text; **Ink 2** (`#94a3b8`) secondary; **Ink 3** (`#64748b`) muted captions.

## Typography

**Display Font:** Inter (variable), fallback `ui-sans-serif, system-ui, sans-serif`
**Numeric Font:** JetBrains Mono, fallback `ui-monospace, monospace`

**Character:** Inter keeps the interface calm and legible; JetBrains Mono makes every amount read as ledger data — monospaced, tabular, exact.

### Hierarchy
- **Display** (600, `clamp(1.75rem, 3vw, 2.5rem)`, lh 1.1): landing hero only. The dashboard never uses it — headings stay compact (`text-lg`, 20px).
- **Headline** (600, 1.25rem): card and page section titles.
- **Body** (400, 0.875rem, lh 1.5): default UI text.
- **Label** (500, 0.75rem, 0.08em tracking, uppercase): eyebrows, tickers, column headers.
- **Numeric** (500, 0.8125rem, JetBrains Mono + `tabular-nums`): all money, token counts, deltas, and dates in tables — the `.num` utility class.

### Named Rules
**The Tabular Ledger Rule.** Every number renders in JetBrains Mono with `font-variant-numeric: tabular-nums`. Digits must align vertically in any column, any row.

## Layout

Spacing grid of **4 / 8 / 12 / 16 / 24 / 32 / 48px**. Section gap 32px; card padding 20px. The page
gutter is `max(20px, calc((100vw - 1200px) / 2))` — content is capped at a 1200px reading column.
The dashboard uses a fixed sidebar + content rail; it collapses to a top-bar nav on small screens.
Depth of nesting, not size, signals hierarchy: page → card → well (`surface-2`) → active well
(`surface-3`).

## Elevation & Depth

Hybrid: hairline borders define surfaces; a soft layered ambient shadow lifts cards just enough to
separate them from the ground. Shadows are ambient, never structural or colored.

### Shadow Vocabulary
- **card** (`box-shadow: 0 1px 2px rgb(0 0 0 / 0.4), 0 8px 24px -12px rgb(0 0 0 / 0.5)`): resting cards and panels.
- **pop** (`box-shadow: 0 0 0 1px var(--border), 0 16px 40px -16px rgb(0 0 0 / 0.6)`): overlays — dialogs, menus, popovers.

### Named Rules
**The Hairline-First Rule.** Separation starts with a `1px` var(--border) hairline. Shadows only ever add ambient depth on top; never draw a borderless floating surface.

## Shapes

Rounded but disciplined: 8px (`sm`) for small controls and badges, 10px (`md`) for inputs and
buttons, 14px (`lg`) for cards and containers. No pill radii except status badges; no clipped or
angled silhouettes. Borders are always the hairline token, never darker, never thicker.

## Components

`cg-*` primitives land in `apps/web/src/app/shared/` and are tracked in `context/ui-registry.md`.
Specs below are binding for every new component.

### Buttons
- **Shape:** 10px radius (`md`), padded 12px 16px, Inter 500.
- **Primary:** emerald `#10b981` fill, `#0b1220` text, hover → `#34d399`.
- **Secondary:** `surface-2` fill, hairline border, `ink` text; hover → `surface-3`.
- **Ghost:** transparent, `ink-2` text; hover → `surface-2` fill + `ink` text.
- **Focus:** 2px `outline-accent` ring, 2px offset (global `:focus-visible`).

### Cards / Containers
- **Corner Style:** 14px (`lg`).
- **Background:** `surface`; nested wells `surface-2`, table stripes alternate with it.
- **Shadow Strategy:** `card` shadow + hairline border (see Elevation).
- **Internal Padding:** 20px; header row separates with a hairline.

### Progress Meters
- **Behavior:** fill color is semantic by percentage — `accent` under the warn threshold, `warn` at ~80%, `danger` at/over 100%. Track is `surface-2`, height 8px, radius `sm`.

### Inputs / Fields
- **Style:** `surface-2` background, hairline border, 10px radius, 12px padding.
- **Focus:** border shifts to `accent` + the global focus ring; error text uses `danger`, never a colored placeholder.

### Navigation
- Sidebar: `bg` ground, items in `ink-2`, active item gets a `surface-2` pill + `accent` left marker; mobile collapses to a top bar with icon nav.

### Alert Ticker
- Top-of-dashboard strip in `surface-2`; severity dot (semantic color) + label-style copy; stays one line, truncating with ellipsis.

## Do's and Don'ts

### Do:
- **Do** reference design tokens (`bg-*`, `surface-*`, `ink-*`, `accent*`) in every component — never raw hex.
- **Do** put every number in `.num` (JetBrains Mono + tabular-nums).
- **Do** keep green/amber/red strictly semantic (The Semantic-Only Rule).
- **Do** use the compact heading scale inside the dashboard; save the display clamp for the landing hero.

### Don't:
- **Don't** add a second accent or decorative color; gradients and purple "AI" styling are banned.
- **Don't** glow, neon, or color shadows; depth is hairline + ambient shadow only.
- **Don't** format money outside `formatUsd` / `@costguard/shared` (integer µUSD in, string out; no floats, no `toFixed` in app code).
- **Don't** introduce new components without a `cg-` prefix, a Vitest component test, and a `ui-registry.md` entry.


### Named Rules
**The One-Accent Rule.** Emerald is the only accent. Its rarity is the point — it marks under-budget health and primary actions, never decoration.

**The Semantic-Only Rule.** Green, amber, and red appear *only* with financial meaning (healthy / crossing / overspend or error). Never use them for flair, illustration, or random variety.
