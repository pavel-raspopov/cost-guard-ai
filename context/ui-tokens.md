# UI Tokens — "The Precise Ledger"

Dark-first, cool slate surfaces, **one emerald accent**, tabular monospace numbers. Identity: a good CFO's dashboard — calm, precise, decisive. No purple AI-gradients, no neon.

## Palette (semantic)

| Token           | Dark value            | Light value           | Use                                |
| --------------- | --------------------- | --------------------- | ---------------------------------- |
| `bg`            | `#0b1220` slate-950   | `#f4f6f9`             | page ground                        |
| `surface`       | `#111a2c`             | `#ffffff`             | cards, panels                      |
| `surface-2`     | `#182338`             | `#eef1f6`             | nested rows, wells, table stripes  |
| `surface-3`     | `#202e47`             | `#e2e7ee`             | hover, active wells                |
| `border`        | `#243252`             | `#d3dae3`             | hairlines                          |
| `text`          | `#e6ecf5`             | `#0f172a`             | primary                            |
| `text-2`        | `#94a3b8` slate-400   | `#475569`             | secondary                          |
| `text-3`        | `#64748b` slate-500   | `#64748b`             | muted, captions                    |
| `accent`        | `#10b981` emerald-500 | `#059669` emerald-600 | primary actions, "on track", brand |
| `accent-strong` | `#34d399` emerald-400 | `#047857` emerald-700 | hover, emphasis                    |
| `accent-soft`   | `#0b2b21`             | `#d1fae5`             | accent fills (thin)                |
| `warn`          | `#f59e0b` amber-500   | `#d97706` amber-600   | near threshold                     |
| `danger`        | `#f87171` red-400     | `#dc2626` red-600     | overspend, destructive, errors     |
| `ok`            | `#34d399` emerald-400 | `#059669` emerald-600 | positive deltas                    |
| `info`          | `#38bdf8` sky-400     | `#0284c7` sky-600     | sync/telegram status hints         |

**Semantic rule:** emerald = under budget & health; amber = crossing; red = overspend & errors. Green/red never used for decorative flair — only meaning.

## Typography

| Role    | Family             | Notes                                                                                              |
| ------- | ------------------ | -------------------------------------------------------------------------------------------------- |
| UI      | `Inter` (variable) | all labels, body, headings                                                                         |
| Numeric | `JetBrains Mono`   | **all money, token counts, deltas, dates-in-tables** — always `font-variant-numeric: tabular-nums` |

- Display scale: `clamp(1.75rem, 3vw, 2.5rem)` hero only on landing; dashboard keeps compact headings (`text-lg/20`).
- Code/inline: JetBrains Mono at `0.8125rem`.

## Shape & Elevation

| Token                     | Value                                                         |
| ------------------------- | ------------------------------------------------------------- |
| radius `sm` / `md` / `lg` | `8px` / `10px` / `14px`                                       |
| shadow card               | `0 1px 2px rgb(0 0 0 / .4), 0 8px 24px -12px rgb(0 0 0 / .5)` |
| shadow pop                | `0 0 0 1px var(--border), 0 16px 40px -16px rgb(0 0 0 / .6)`  |
| hairline                  | `1px solid var(--border)`                                     |

## Spacing

`4/8/12/16/24/32/48` grid. Section gap `32px`; card padding `20px`; page gutter `max(20px, calc((100vw - 1200px)/2))`.

## Tailwind v4 mapping (`app/web/src/styles.css`)

```css
@import 'tailwindcss';

@theme {
  --color-bg: #0b1220;
  --color-surface: #111a2c;
  --color-surface-2: #182338;
  --color-surface-3: #202e47;
  --color-border: #243252;
  --color-ink: #e6ecf5;
  --color-ink-2: #94a3b8;
  --color-ink-3: #64748b;
  --color-accent: #10b981;
  --color-accent-strong: #34d399;
  --color-accent-soft: #0b2b21;
  --color-warn: #f59e0b;
  --color-danger: #f87171;
  --color-ok: #34d399;
  --color-info: #38bdf8;
  --font-ui: 'Inter', ui-sans-serif, system-ui, sans-serif;
  --font-num: 'JetBrains Mono', ui-monospace, monospace;
  --radius-sm: 8px;
  --radius-md: 10px;
  --radius-lg: 14px;
}
```

Light mode = CSS variables swapped under a `.light` root (or `prefers-color-scheme`), driven by Telegram theme for the Mini App via `@telegram-apps/sdk` theme-param binding. Utility classes reference tokens only — **no raw hex in components** (exception: Telegram Mini App theme CSS vars from SDK).

## Fonts

Google Fonts: `Inter` + `JetBrains Mono`. Loaded once in `index.html`; `font-display: swap`. (Self-host in Docker prod image to avoid external calls.)
