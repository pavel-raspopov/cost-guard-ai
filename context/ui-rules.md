# UI Rules

Follows `context/ui-tokens.md`. These rules apply to both the web dashboard and the Telegram Mini App (same design language, different densities).

## Tokens & CSS

- **Never hardcode hex/rgb or raw Tailwind palette classes** — use token utilities only (`bg-surface`, `text-ink-2`, `text-accent`, …). Exception: Mini App theme CSS vars provided by `@telegram-apps/sdk`.
- All money/numbers: `font-num` + `tabular-nums`. Zero exceptions.
- Hover/focus: `focus-visible:ring-2 ring-accent/60` — never persistent focus rings.
- Motion: `prefers-reduced-motion` honored; only micro-animations (transition opacity/transform 150ms). No page-load animation kabooms.

## Layout

- **Dashboard (web):** fixed left sidebar (Dashboard, Usage, Subscriptions, Budgets, Settings) on ≥1024px; top bar with the alert ticker; bottom nav on <640px. Page gutter `max(20px, …)`; cards `rounded-lg shadow-card border border-border bg-surface`.
- **Mini App (Telegram):** bottom nav (Today, Budgets, Add); content respects Telegram `safe-area-inset-*`; single "am I on track" hero card on Today; dense but ≥44px touch targets; no hover states.
- Responsive floor: web ≥360px no horizontal overflow; Mini App uses full viewport (no scroll jank — virtualized/limited lists).

## Components

- Buttons: primary = `bg-accent text-[#04110a] font-medium` (dark contrast on emerald) or `text-white` on light; secondary = `border border-border bg-surface text-ink hover:bg-surface-2`; ghost = text-only.
- Cards: header row (title `text-sm font-medium text-ink-2` + action), body, optional footer hairline.
- Progress bars (budget meters): track `bg-surface-2`, fill `bg-accent`; at ≥80% `bg-warn`, at ≥100% `bg-danger`. Show `µ` numeric label right-aligned (`font-num`).
- Charts: sparklines + bar charts only (hand-rolled SVG, no chart lib unless needed); grid lines `stroke-border`, series `stroke-accent`, danger series `stroke-danger`. `@defer` chart widgets off the initial paint.
- Tables: `text-sm`, header `text-ink-2 text-xs uppercase tracking-wide`, zebra `bg-surface-2/50`, numeric columns right-aligned `font-num`.
- Empty states: icon + one-line explainer + one CTA ("Add your first subscription"). Never raw "No data".
- Alert ticker: single-line, amber/red by max severity, tap → `/dashboard/budgets`.

## State & Data

- **Signals-only state** (`signal()`, `computed()`, `input()`, `output()`); no `zone.js`, no `BehaviorSubject` outside interop transients.
- Server data via `httpResource`/`rxResource` (Angular 22) or plain `fetch` + manual signals in the Mini App context; errors surface as inline banner + retry, never silent.
- Numbers arrive as strings (µUSD) from API in payloads/graphs — parse in services, format in components via `libs/shared` helpers.

## Content & Copy

- Calm, precise voice; state exactly what the number means ("$32.10 this week · 8% under your $35 budget").
- Dates: ISO-like short (`Aug 28`) in tables; relative ("in 12 days") for renewals/exceed-date.

## Registry

Add every new component to `context/ui-registry.md` before building; `/imprint` after new UI.
