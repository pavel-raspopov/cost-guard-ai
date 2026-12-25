import { z } from 'zod';
import { isValidIsoDate } from './dates.js';
import {
  BILLING_CYCLES,
  BUDGET_PERIODS,
  BUDGET_SCOPES,
  PROVIDERS,
  SUBSCRIPTION_CATEGORIES,
  USAGE_SOURCES,
} from './enums.js';
import { usdToMicroUsd } from './money.js';

/**
 * Shared zod DTOs. The API validates with these (global ZodValidationPipe);
 * the web app uses `.safeParse` client-side for the same schemas.
 * Money always arrives from the client as a decimal USD string and is
 * converted to µUSD inside the API repository/service layer.
 */

const usdString = z
  .string()
  .regex(/^\d+(\.\d{1,6})?$/, 'USD amount must be a positive decimal string (≤ 6 dp)')
  .refine((v) => {
    try {
      usdToMicroUsd(v);
      return true;
    } catch {
      return false;
    }
  }, 'Amount is too large');

const isoDate = z.string().refine(isValidIsoDate, 'Expected YYYY-MM-DD');

// ---- auth ----
export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'password must be at least 8 characters'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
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
  initData: z.string().min(1).max(8192),
});
export type TelegramAuthInput = z.infer<typeof telegramAuthSchema>;

// ---- provider connections ----
export const createConnectionSchema = z.object({
  provider: z.enum(PROVIDERS),
  label: z.string().trim().min(1).max(60),
  apiKey: z.string().trim().min(1).max(300),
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
  costUsd: usdString.refine((v) => Number(v) > 0, 'Amount must be > 0'),
  source: z.enum(USAGE_SOURCES).default('manual'),
  occurredAt: isoDate.optional(),
  note: z.string().max(240).optional(),
});
export type CreateUsageEntryInput = z.infer<typeof createUsageEntrySchema>;

export const usageEntrySchema = z.object({
  id: z.string().uuid(),
  connectionId: z.string().uuid().nullable(),
  provider: z.enum(PROVIDERS),
  model: z.string().nullable(),
  source: z.enum(USAGE_SOURCES),
  tokensPrompt: z.number().int().min(0),
  tokensCompletion: z.number().int().min(0),
  costMicroUsd: z.number().int().min(0),
  occurredAt: isoDateTime,
  note: z.string().nullable(),
  createdAt: isoDateTime,
});
export type UsageEntry = z.infer<typeof usageEntrySchema>;

export const usageEntryResponseSchema = z.object({ transaction: usageEntrySchema });
export type UsageEntryResponse = z.infer<typeof usageEntryResponseSchema>;

export const usageListResponseSchema = z.object({
  transactions: z.array(usageEntrySchema),
  total: z.number().int().min(0),
});
export type UsageListResponse = z.infer<typeof usageListResponseSchema>;

export const usageDayBucketSchema = z.object({
  date: isoDate,
  costMicroUsd: z.number().int().min(0),
  transactions: z.number().int().min(0),
});
export const usageModelBucketSchema = z.object({
  model: z.string().nullable(),
  provider: z.enum(PROVIDERS),
  costMicroUsd: z.number().int().min(0),
  transactions: z.number().int().min(0),
});
export const usageProviderBucketSchema = z.object({
  provider: z.enum(PROVIDERS),
  costMicroUsd: z.number().int().min(0),
  transactions: z.number().int().min(0),
});

export const usageAggregatesResponseSchema = z.object({
  range: z.object({
    from: isoDate,
    to: isoDate,
    timezone: z.string().min(1),
  }),
  totals: z.object({
    costMicroUsd: z.number().int().min(0),
    transactions: z.number().int().min(0),
    tokensPrompt: z.number().int().min(0),
    tokensCompletion: z.number().int().min(0),
  }),
  byDay: z.array(usageDayBucketSchema),
  byModel: z.array(usageModelBucketSchema),
  byProvider: z.array(usageProviderBucketSchema),
});
export type UsageAggregatesResponse = z.infer<typeof usageAggregatesResponseSchema>;

const usageRangeFields = {
  from: isoDate.optional(),
  to: isoDate.optional(),
  provider: z.enum(PROVIDERS).optional(),
  model: z.string().min(1).max(120).optional(),
  source: z.enum(USAGE_SOURCES).optional(),
};

function checkRange<T extends z.ZodType<{ from?: string; to?: string }>>(schema: T) {
  return schema.superRefine((value, ctx) => {
    if (value.from && value.to && value.from > value.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['from'],
        message: '`from` must be on or before `to`',
      });
    }
  });
}

export const usageRangeQuerySchema = checkRange(z.object(usageRangeFields));
export type UsageRangeQuery = z.infer<typeof usageRangeQuerySchema>;

export const usageListQuerySchema = checkRange(
  z.object({
    ...usageRangeFields,
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  }),
);
export type UsageListQuery = z.infer<typeof usageListQuerySchema>;

// ---- subscriptions ----
const subscriptionPrice = usdString.refine((v) => {
  try {
    return usdToMicroUsd(v) > 0;
  } catch {
    return false;
  }
}, 'Amount must be > 0');

const subscriptionFields = {
  name: z.string().trim().min(1).max(80),
  vendor: z.string().trim().max(80).nullable().optional(),
  category: z.enum(SUBSCRIPTION_CATEGORIES),
  priceUsd: subscriptionPrice,
  currency: z.enum(['usd']),
  billingCycle: z.enum(BILLING_CYCLES),
  nextRenewalAt: isoDate.nullable().optional(),
  isActive: z.boolean(),
};

export const createSubscriptionSchema = z.object({
  ...subscriptionFields,
  currency: z.enum(['usd']).default('usd'),
  isActive: z.boolean().default(true),
});
export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;

export const updateSubscriptionSchema = z
  .object({
    name: subscriptionFields.name.optional(),
    vendor: subscriptionFields.vendor,
    category: subscriptionFields.category.optional(),
    priceUsd: subscriptionFields.priceUsd.optional(),
    currency: subscriptionFields.currency.optional(),
    billingCycle: subscriptionFields.billingCycle.optional(),
    nextRenewalAt: subscriptionFields.nextRenewalAt,
    isActive: subscriptionFields.isActive.optional(),
  })
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: 'At least one field is required',
  });
export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionSchema>;

export const subscriptionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(80),
  vendor: z.string().nullable(),
  category: z.enum(SUBSCRIPTION_CATEGORIES),
  priceMicroUsd: z.number().int().min(0),
  monthlyMicroUsd: z.number().int().min(0),
  currency: z.enum(['usd']),
  billingCycle: z.enum(BILLING_CYCLES),
  nextRenewalAt: isoDateTime.nullable(),
  isActive: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Subscription = z.infer<typeof subscriptionSchema>;

export const subscriptionResponseSchema = z.object({ subscription: subscriptionSchema });
export type SubscriptionResponse = z.infer<typeof subscriptionResponseSchema>;

export const subscriptionListResponseSchema = z.object({
  subscriptions: z.array(subscriptionSchema),
});
export type SubscriptionListResponse = z.infer<typeof subscriptionListResponseSchema>;

export const subscriptionCategoryRollupSchema = z.object({
  category: z.enum(SUBSCRIPTION_CATEGORIES),
  count: z.number().int().min(0),
  monthlyMicroUsd: z.number().int().min(0),
});
export type SubscriptionCategoryRollup = z.infer<typeof subscriptionCategoryRollupSchema>;

export const subscriptionRollupResponseSchema = z.object({
  monthlyTotalMicroUsd: z.number().int().min(0),
  activeCount: z.number().int().min(0),
  byCategory: z.array(subscriptionCategoryRollupSchema),
});
export type SubscriptionRollupResponse = z.infer<typeof subscriptionRollupResponseSchema>;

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
