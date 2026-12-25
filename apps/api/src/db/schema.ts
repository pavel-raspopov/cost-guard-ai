import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * CostGuard schema — the single source of truth.
 * Docs: context/architecture.md ("Data Model").
 * Money: numeric(18,6) USD in DB; integer µUSD in app code (libs/shared).
 */

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email'),
    passwordHash: text('password_hash'),
    telegramUserId: bigint('telegram_user_id', { mode: 'number' }),
    telegramChatId: bigint('telegram_chat_id', { mode: 'number' }),
    currency: text('currency').notNull().default('usd'),
    timezone: text('timezone').notNull().default('UTC'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('users_email_unique').on(t.email),
    uniqueIndex('users_telegram_user_id_unique').on(t.telegramUserId),
    uniqueIndex('users_telegram_chat_id_unique').on(t.telegramChatId),
  ],
);

export const providerConnections = pgTable(
  'provider_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // openrouter | openai | anthropic
    label: text('label').notNull(),
    encryptedApiKey: text('encrypted_api_key').notNull(),
    lastSnapshotUsage: numeric('last_snapshot_usage', {
      precision: 18,
      scale: 6,
    }),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('provider_connections_user_id_idx').on(t.userId)],
);

export const usageTransactions = pgTable(
  'usage_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id').references(
      () => providerConnections.id,
      {
        onDelete: 'set null',
      },
    ),
    source: text('source').notNull(), // api_sync | manual | csv
    provider: text('provider').notNull(),
    model: text('model'),
    tokensPrompt: integer('tokens_prompt').notNull().default(0),
    tokensCompletion: integer('tokens_completion').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 18, scale: 6 }).notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    note: text('note'),
    dedupeHash: text('dedupe_hash'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('usage_transactions_user_occurred_idx').on(t.userId, t.occurredAt),
    index('usage_transactions_connection_occurred_idx').on(
      t.connectionId,
      t.occurredAt,
    ),
    uniqueIndex('usage_transactions_dedupe_idx').on(t.dedupeHash),
  ],
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    vendor: text('vendor'),
    category: text('category').notNull(), // ai_tool | hosting | saas | other
    priceMicroUsd: bigint('price_micro_usd', { mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('usd'),
    billingCycle: text('billing_cycle').notNull(), // monthly | yearly | weekly | usage
    nextRenewalAt: timestamp('next_renewal_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('subscriptions_user_id_idx').on(t.userId),
    uniqueIndex('subscriptions_user_id_name_lower_idx').on(
      t.userId,
      sql`lower(${t.name})`,
    ),
  ],
);
export const budgets = pgTable(
  'budgets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    scope: text('scope').notNull(), // total | provider | category
    scopeRef: text('scope_ref'),
    period: text('period').notNull(), // monthly | weekly
    limitMicroUsd: bigint('limit_micro_usd', { mode: 'number' }).notNull(),
    thresholds: integer('thresholds').array().notNull().default([50, 80, 100]),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('budgets_user_id_idx').on(t.userId)],
);

export const alertEvents = pgTable(
  'alert_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    budgetId: uuid('budget_id')
      .notNull()
      .references(() => budgets.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    thresholdPct: integer('threshold_pct').notNull(),
    // Budget-period key computed from the budget period + user timezone,
    // e.g. '2026-12' (monthly) or '2026-W51' (weekly).
    periodKey: text('period_key').notNull(),
    message: text('message').notNull(),
    deliveredAt: timestamp('delivered_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // One alert per (budget, threshold, period) — prevents re-run spam across
    // the whole budget period (not just a single delivered_at day).
    uniqueIndex('alert_events_budget_threshold_period_idx').on(
      t.budgetId,
      t.thresholdPct,
      t.periodKey,
    ),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type ProviderConnection = typeof providerConnections.$inferSelect;
export type NewProviderConnection = typeof providerConnections.$inferInsert;
export type UsageTransaction = typeof usageTransactions.$inferSelect;
export type NewUsageTransaction = typeof usageTransactions.$inferInsert;
export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;
export type Budget = typeof budgets.$inferSelect;
export type NewBudget = typeof budgets.$inferInsert;
export type AlertEvent = typeof alertEvents.$inferSelect;
export type NewAlertEvent = typeof alertEvents.$inferInsert;
