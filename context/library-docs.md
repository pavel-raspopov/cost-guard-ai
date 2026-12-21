# Library Docs — project-specific patterns

**Rule:** before using any third-party library, load its skill (if available) and read the official current docs — check these notes first; if an API detail is missing or may have changed, use Context7 MCP (`resolve-library-id` → `query-docs`, configured in `opencode.json`/`.mcp.json`) or the `find-docs` skill (`npx ctx7@latest library|docs`). These notes capture project wiring after it's verified on this stack.

## Angular 22 (zoneless + signals)

- Bootstrap: `bootstrapApplication(AppComponent, { providers: [provideZonelessChangeDetection(), provideRouter(routes, withViewTransitions())] })`.
- No `zone.js` anywhere (do not install it). `provideZonelessChangeDetection@Angular ≥ 20`.
- Server data: `httpResource<T>(() => url)` (camel `@angular/common/http`) for one-shot GETs; `rxResource` + `signal()` writes for mutations. On error: set service error signal, render `cg-alert`.
- Control flow tokens: `@if (x(); as v)`, `@for (item of list(); track item.id)`, `@defer (on viewport) { <cg-chart-line/> }`.
- Lazy routes: `loadComponent: () => import('./feature/feature.component')`; preload `withPreloading(PreloadAllModules)` for the dashboard only.

## Tailwind CSS v4

- Dev deps: `tailwindcss@^4`, `@tailwindcss/postcss`. PostCSS `plugins: { '@tailwindcss/postcss': {} }`.
- One `src/styles.css` with `@import "tailwindcss";` + `@theme { … }` block (tokens in `ui-tokens.md`). No `tailwind.config.js` needed.
- Dark default tokens are the fallback; light variant swaps CSS vars under `.light`.
- Do not use `@layer` overrides for tokens; extend `@theme` only.

## @telegram-apps/sdk 3.x (Mini App)

- Bootstrap: `import { init, initTelegramWebApp } from '@telegram-apps/sdk'` → `const tg = initTelegramWebApp(); init({ credentials: tg.initData }); init({ options: { cssVars: true }});` binds theme CSS vars (`--tg-theme-*`) — map them to our tokens in the Mini App stylesheet.
- Auth: never trust client data. Send raw `initData` to `POST {API}/telegram/auth`; the **API validates** the initData HMAC-SHA256 signature using `@telegram-apps/init-data-node` (parse + `validate`) with `TELEGRAM_BOT_TOKEN`; server returns a short-lived JWT.
- Use `@telegram-apps/sdk` reactivity helpers (`useLaunchParams`/signals) in Angular via effect bridges only.
- Guard: if opened outside Telegram (browser devtools): the SDK yields mock `initData` — handle gracefully with a "preview mode" banner.

## grammY (Telegram Bot, `apps/api/src/modules/telegram/`)

- Bot instance created with `TELEGRAM_BOT_TOKEN`; **long-polling in dev** (`bot.start()`), **webhook in prod** (`bot.api.setWebhook(PUBLIC_API_URL + '/telegram/bot', secret_token)`).
- Webhook endpoint: Nest controller `POST /telegram/bot` that forwards raw update JSON to a grammY `webhookCallback` adapter.
- Alerts: `bot.api.sendMessage(chat_id, text, { reply_markup: { inline_keyboard: [[{ text: 'Open CostGuard', web_app: { url: PUBLIC_WEB_URL } }]] } })`.
- Commands: `/start` (link/upsert chat), `/budgets` (inline status list). Keep handlers in `telegram.handlers.ts`.

## Drizzle ORM 0.45 + drizzle-kit

- Driver: `postgres` (postgres.js). Client: `drizzle(pg, { schema })`.
- `drizzle.config.ts`: `schema: 'src/db/schema.ts', out: 'drizzle', dialect: 'postgresql', dbCredentials: { url: process.env.DATABASE_URL }`.
- Commands in `apps/api`: `drizzle-kit generate` (diff schema→SQL), `drizzle-kit migrate` (apply). Fresh DB bootstraps by running all `drizzle/*.sql`.
- `numeric` columns type as `string` — map to µUSD in repository layer (see `code-standards.md`).

## NestJS 12 (ESM)

- `"type": "module"`, `module: "nodenext"`, relative imports include `.js` extension in TS source.
- `nest build` output stays ESM; Docker runtime `node dist/main.js`. (NestJS 12 is ESM-first; do **not** add CJS interop hacks.)
- Global pieces via `APP_*` tokens: `ZodValidationPipe`, `JwtAuthGuard`, `LoggingInterceptor`, `HttpExceptionFilter`.
- Schedule: `SchedulerRegistry` + `@Cron` from `@nestjs/schedule` at module `src/modules/jobs`.

## OpenRouter API (verified)

- `GET {OPENROUTER_BASE_URL}/key` with header `Authorization: Bearer <key>`:
  `{ data: { label, usage, usage_daily, usage_weekly, usage_monthly, limit, limit_remaining, is_free_tier, … } }` — `usage_*` are cumulative **USD credits used**.
- Sync = snapshot `usage`, store delta as one usage_transaction with `dedupe_hash`. (No per-request enumeration needed in v1; per-model attribution optional later.)
- Docs: https://openrouter.ai/docs/api-reference/limits → "Checking your limits".

## Crypto & security

- Passwords: `argon2` (argon2id, memoryCost 19456, default). JWT: `@nestjs/jwt` (HS256) in httpOnly cookie.
- Provider keys: AES-256-GCM via node `crypto`, `ENCRYPTION_KEY` (32B hex). Never log decrypted keys.

## Tunnel for local Telegram testing

- `cloudflared tunnel --url http://localhost:3000` → stable public `https://*.trycloudflare.com` → register webhook with that URL. Document exact command in the Phase 5 plan.
