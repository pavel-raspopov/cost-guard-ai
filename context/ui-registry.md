# UI Registry

Update **after** every feature. Status: `planned` → `shipped`. When shipping, note file path and key API.

## Shared primitives (`apps/web/src/app/shared/`)

| Component         | Status  | Purpose                                        |
| ----------------- | ------- | ---------------------------------------------- |
| `cg-button`       | planned | primary/secondary/ghost variants (ui-rules.md) |
| `cg-card`         | planned | surface panel w/ hairline + radius-lg          |
| `cg-progress-bar` | planned | budget meter; accent→warn→danger by pct        |
| `cg-badge`        | planned | plan-less status tags (Synced, Over, Manual)   |
| `cg-money`        | planned | JetBrains Mono tabular USD/µUSD formatter span |
| `cg-empty-state`  | planned | icon + copy + CTA                              |
| `cg-chart-line`   | planned | hand-rolled SVG sparkline/area (accent series) |
| `cg-chart-bars`   | planned | daily grouped bars (accent/danger)             |
| `cg-table`        | planned | sortable table w/ zebra + numeric alignment    |
| `cg-alert-ticker` | planned | top-bar severity ticker                        |
| `cg-toast`        | planned | transient feedback (synced, saved)             |
| `cg-dialog`       | planned | confirm/quick-entry modal (a11y)               |

## Dashboard pages (`apps/web/src/app/dashboard/`)

| Route                      | Component(s)                                                                                                 | Status  | Notes                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ | ------- | -------------------------------------- |
| `/login`                   | login form                                                                                                   | planned | JWT cookie flow                        |
| `/dashboard`               | overview: month vs budget hero, cg-chart-line (30d), top models table, subscriptions mini-list, alert ticker | planned | mock-data first per build-plan Phase 1 |
| `/dashboard/usage`         | aggregates: cg-chart-bars by day, provider split, models table, manual-entry form, CSV export                | planned |                                        |
| `/dashboard/subscriptions` | ledger table, add/edit dialog (price as $ input → µUSD), rollup card                                         | planned |                                        |
| `/dashboard/budgets`       | budget list w/ progress, create/edit dialog (scope, period, limit, thresholds), alert history                | planned |                                        |
| `/dashboard/settings`      | profile (email), provider connections (add/sync/remove), Telegram link card                                  | planned |                                        |

## Telegram Mini App surface (`apps/web/src/app/telegram/`)

| Route       | Component(s)                                                                    | Status  | Notes         |
| ----------- | ------------------------------------------------------------------------------- | ------- | ------------- |
| `/telegram` | `initTelegramWebApp` bootstrap + `/telegram/auth` → JWT                         | planned | before any UI |
| Today       | hero card "month spend vs budget", mini progress, top-3 spenders, quick-add FAB | planned |               |
| Budgets     | list w/ cg-progress-bar + dropdown to open in web                               | planned |               |
| Add         | quick manual entry (amount, provider/model, note)                               | planned |               |

## Bot surface (API-driven, no UI components)

`/telegram/bot` — grammY: `/start`, `/budgets`, alert push on thresholds. Alerts include Mini App `web_app` button / deep link `tg://resolve?domain=<bot>&appname=<app>`.

## Landing (`apps/web`, public)

| Route | Status  | Notes                                                                              |
| ----- | ------- | ---------------------------------------------------------------------------------- |
| `/`   | planned | hero (display clamp), feature grid, "open dashboard" CTA, stack/portfolio footnote |

---

Naming convention: prefix `cg-` (CostGuard). New components require approval in review; run `/imprint` after shipping UI.
