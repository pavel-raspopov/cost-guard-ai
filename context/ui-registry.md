# UI Registry

Update **after** every feature. Status: `planned` → `shipped`. When shipping, note file path and key API.

## Shared primitives (`apps/web/src/app/shared/`)

| Component         | Status  | Purpose                                        | Notes                                                            |
| ----------------- | ------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| `cg-button`       | shipped | primary/secondary/ghost variants (ui-rules.md) | `button[cg-button]` attribute component, `variant` input          |
| `cg-card`         | shipped | surface panel w/ hairline + radius-lg          | projects content                                                 |
| `cg-progress-bar` | shipped | budget meter; accent→warn→danger by pct        | `value`/`max` (µUSD), semantic fill per DESIGN.md                 |
| `cg-badge`        | shipped | plan-less status tags (Synced, Over, Manual)   | `tone` input                                                     |
| `cg-money`        | shipped | JetBrains Mono tabular USD/µUSD formatter span | wraps `formatUsd`; the only sanctioned money display              |
| `cg-empty-state`  | shipped | icon + copy + CTA                              | `icon`/`title`/`message` inputs, projected CTA                   |
| `cg-chart-line`   | shipped | hand-rolled SVG sparkline/area (accent series) | µUSD points → normalized viewBox; no chart lib                   |
| `cg-chart-bars`   | shipped | daily grouped bars (accent/danger)             | `CgChartBar[]` (value + semantic tone)                           |
| `cg-alert-ticker` | shipped | top-bar severity ticker                        | `AlertTickerItem[]`; severity dot + uppercase label              |
| `cg-table`        | planned | sortable table w/ zebra + numeric alignment    | top-models uses plain `<table>` for now                          |
| `cg-toast`        | planned | transient feedback (synced, saved)             |                                                                  |
| `cg-dialog`       | shipped | confirm/quick-entry modal (a11y)               | `shared/cg-dialog.ts`; native `<dialog>` centered via `m-auto` (Tailwind preflight resets UA margin), `open`/`title`/`dismissible` inputs, `closed` output via close/Escape/backdrop |

## Dashboard pages (`apps/web/src/app/dashboard/`)

| Route                      | Component(s)                                                                                                 | Status              | Notes                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------- | -------------------------------------------------------------------- |
| `/login`                   | `pages/login.ts`                                                                                             | shipped             | zod client-side (`loginSchema`), mocked-service tests; wired to API  |
| `/dashboard`               | `dashboard/layout.ts` (shell) + `overview.ts`                                                                | shipped (live data) | live month spend, 30d chart, top 5 models, live subscriptions rollup card (total/active/by-category, Manage link, empty CTA), loading/error/empty; "No budget yet" (Phase 4), empty ticker; fixed mobile bottom nav (`fixed inset-x-0 bottom-0`, `<sm`, 5 sections), `main` `pb-24 sm:pb-8`; footer `Phase 3 · live data` |
| `/dashboard/usage`         | `dashboard/usage.ts` + `usage/usage.service.ts` + `usage/usage-dates.ts`                                     | shipped             | live 7/30/90d presets, stats, daily bars, provider model tables (By provider compact `Tx`; By model horizontal-scroll `overflow-x-auto min-w-[420px]` with full `Transactions` header and `pr-4` gap after Cost), 50/page transactions, CSV link, empty/error states |
| `/dashboard/subscriptions` | `dashboard/subscriptions.ts` + `subscriptions/{subscriptions.service.ts, subscription-form.ts, subscription-format.ts}` | shipped             | Live ledger: rollup cards (monthly total, active count, by-category), add/edit `cg-subscription-form` dialog (native `cg-dialog`, shared schema validation), delete confirm, Deactivate/Activate via PATCH; empty/loading/error states; horizontally scrollable table (`overflow-x-auto min-w-[720px]`), mobile 375px verified |
| `/dashboard/budgets`       | `dashboard/placeholder.ts`                                                                                   | placeholder          | Phase 4                                                              |
| `/dashboard/settings`      | `dashboard/settings.ts` + `connections/connections.service.ts`                                                | shipped              | Provider connections: add OpenRouter key (label + secret), first sync, status, Sync now; zod shared contracts |

Auth: `auth/auth.service.ts` (signal store) + `auth/auth.guard.ts` (`/dashboard/**`, `returnUrl`).

## Telegram Mini App surface (`apps/web/src/app/telegram/`)

| Route              | Component(s)                                                                                     | Status              | Notes                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------ | ------------------- | -------------------------------------------------------------------------------- |
| `/telegram`        | `telegram/shell.ts` (header + preview banner + bottom nav) + `telegram.service.ts` + `telegram-sdk.ts` | shipped (mock data) | `TELEGRAM_SDK` adapter (`isTMA`→`init`→`retrieveRawInitData`), initData → `/telegram/auth`, preview mode outside TG |
| `/telegram` (Today) | `telegram/pages/today.ts` — hero card + `cg-progress-bar` + recent usage                         | shipped (mock data) | deterministic µUSD mocks (`telegram/mocks.ts`); Budgets/Settings → `dashboard/placeholder.ts` |
| Budgets            | bottom-nav tab → placeholder                                                                     | placeholder         | Phase 4                                                                          |
| Settings           | bottom-nav tab → placeholder                                                                     | placeholder         | Phase 2                                                                          |

API: `apps/api/src/modules/telegram/` — `POST /telegram/auth` validates initData HMAC server-side (`@telegram-apps/init-data-node`), upserts user by `telegram_user_id`, sets httpOnly `cg_token` (reuses `AuthService.signSession`).

## Bot surface (API-driven, no UI components)

`/telegram/bot` — grammY: `/start`, `/budgets`, alert push on thresholds. Alerts include Mini App `web_app` button / deep link `tg://resolve?domain=<bot>&appname=<app>`.

## Landing (`apps/web`, public)

| Route | Status  | Notes                                                                              |
| ----- | ------- | ---------------------------------------------------------------------------------- |
| `/`   | shipped | hero (display clamp), feature grid, "open dashboard" CTA — `pages/landing.ts`; auth-aware via `AuthService` (`me()` restore on load): signed-in header shows `Sign out` only, hero shows `Open dashboard` only; signed-out shows `Sign in` in header + hero |

---

Naming convention: prefix `cg-` (CostGuard). New components require approval in review; run `/imprint` after shipping UI.
