import { z } from 'zod';
import {
  BILLING_CYCLES,
  BUDGET_PERIODS,
  BUDGET_SCOPES,
  PROVIDERS,
  SUBSCRIPTION_CATEGORIES,
  USAGE_SOURCES,
} from './enums.js';

/**
 * Shared zod DTOs. The API validates with these (global ZodValidationPipe);
 * the web app uses `.safeParse` client-side for the same schemas.
 * Money always arrives from the client as a decimal USD string and is
 * converted to µUSD inside the API repository/service layer.
 */

const usdString = z
  .string()
  .regex(/^\d+(\.\d{1,6})?$/, 'USD amount must be a positive decimal string (≤ 6 dp)')
  .refine((v) => Number(v) >= 0, 'Amount must be ≥ 0');

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

// ---- auth ----
export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'password must be at least 8 characters'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const authUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email().nullable(),
  currency: z.string().min(1),
  timezone: z.string().min(1),
});
export type AuthUser = z.infer<typeof authUserSchema>;

/** Web login/register response — the session JWT rides only in the httpOnly cookie. */
export const userResponseSchema = z.object({
  user: authUserSchema,
});
export type UserResponse = z.infer<typeof userResponseSchema>;

/** Telegram Mini App auth response — includes the in-memory Bearer token. */
export const telegramAuthResponseSchema = z.object({
  user: authUserSchema,
  token: z.string().min(1),
});
export type TelegramAuthResponse = z.infer<typeof telegramAuthResponseSchema>;

export const telegramAuthSchema = z.object({
  initData: z.string().min(1),
});
export type TelegramAuthInput = z.infer<typeof telegramAuthSchema>;

// ---- provider connections ----
export const createConnectionSchema = z.object({
  provider: z.enum(PROVIDERS),
  label: z.string().min(1).max(60),
  apiKey: z.string().min(1).max(300),
});
export type CreateConnectionInput = z.infer<typeof createConnectionSchema>;

const isoDateTime = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Expected ISO datetime');

/** Safe connection shape returned by the API — never includes key material. */
export const connectionSchema = z.object({
  id: z.string().uuid(),
  provider: z.enum(PROVIDERS),
  label: z.string().min(1).max(60),
  lastSnapshotUsageMicroUsd: z.number().int().min(0).nullable(),
  lastSyncedAt: isoDateTime.nullable(),
  isActive: z.boolean(),
  createdAt: isoDateTime,
});
export type Connection = z.infer<typeof connectionSchema>;

export const connectionListResponseSchema = z.object({
  connections: z.array(connectionSchema),
});
export type ConnectionListResponse = z.infer<typeof connectionListResponseSchema>;

export const connectionResponseSchema = z.object({
  connection: connectionSchema,
});
export type ConnectionResponse = z.infer<typeof connectionResponseSchema>;

export const syncConnectionResponseSchema = z.object({
  connection: connectionSchema,
  synced: z.boolean(),
  deltaMicroUsd: z.number().int().min(0),
});
export type SyncConnectionResponse = z.infer<typeof syncConnectionResponseSchema>;

// ---- usage transactions ----
export const createUsageEntrySchema = z.object({
  provider: z.enum(PROVIDERS),
  model: z.string().max(120).optional(),
  costUsd: usdString,
  source: z.enum(USAGE_SOURCES).default('manual'),
  occurredAt: isoDate.optional(),
  note: z.string().max(240).optional(),
});
export type CreateUsageEntryInput = z.infer<typeof createUsageEntrySchema>;

// ---- subscriptions ----
export const createSubscriptionSchema = z.object({
  name: z.string().min(1).max(80),
  vendor: z.string().max(80).optional(),
  category: z.enum(SUBSCRIPTION_CATEGORIES),
  priceUsd: usdString,
  currency: z.enum(['usd']).default('usd'),
  billingCycle: z.enum(BILLING_CYCLES),
  nextRenewalAt: isoDate.optional(),
  isActive: z.boolean().default(true),
});
export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;

export const updateSubscriptionSchema = createSubscriptionSchema.partial();
export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionSchema>;

// ---- budgets ----
export const createBudgetSchema = z.object({
  name: z.string().min(1).max(80),
  scope: z.enum(BUDGET_SCOPES),
  scopeRef: z.string().max(40).optional(),
  period: z.enum(BUDGET_PERIODS),
  limitUsd: usdString,
  thresholds: z.array(z.number().int().min(1).max(100)).default([50, 80, 100]),
  isActive: z.boolean().default(true),
});
export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;

export const updateBudgetSchema = createBudgetSchema.partial();
export type UpdateBudgetInput = z.infer<typeof updateBudgetSchema>;
