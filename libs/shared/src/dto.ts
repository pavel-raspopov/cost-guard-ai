import { z } from 'zod';
import { isValidIsoDate } from './dates.js';
import {
  BILLING_CYCLES,
  BUDGET_PERIODS,
  BUDGET_SCOPES,
  PROVIDERS,
  SUBSCRIPTION_CATEGORIES,
  USAGE_SOURCES,
  type BudgetScope,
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
const budgetLimit = usdString.refine((v) => {
  try {
    return usdToMicroUsd(v) > 0;
  } catch {
    return false;
  }
}, 'Amount must be > 0');
const budgetName = z.string().trim().min(1).max(80);
const budgetScopeRef = z.string().trim().min(1).max(40).nullable().optional();
const budgetThresholds = z
  .array(z.number().int().min(1).max(100))
  .min(1)
  .max(10)
  .refine((values) => new Set(values).size === values.length, 'Thresholds must be unique')
  .transform((values) => [...values].sort((a, b) => a - b));

const budgetFields = {
  name: budgetName,
  scope: z.enum(BUDGET_SCOPES),
  scopeRef: budgetScopeRef,
  period: z.enum(BUDGET_PERIODS),
  limitUsd: budgetLimit,
  thresholds: budgetThresholds,
  isActive: z.boolean(),
};

export function budgetScopeRefError(
  scope: BudgetScope,
  scopeRef: string | null | undefined,
): string | null {
  if (scope === 'total') {
    return scopeRef == null ? null : 'scopeRef must be null for a total budget';
  }
  if (!scopeRef) return `scopeRef is required for a ${scope} budget`;
  if (scope === 'provider' && !(PROVIDERS as readonly string[]).includes(scopeRef)) {
    return 'scopeRef must be a supported provider';
  }
  if (scope === 'category' && !(SUBSCRIPTION_CATEGORIES as readonly string[]).includes(scopeRef)) {
    return 'scopeRef must be a supported category';
  }
  return null;
}

export const createBudgetSchema = z
  .object({
    ...budgetFields,
    thresholds: budgetThresholds.default([50, 80, 100]),
    isActive: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    const issue = budgetScopeRefError(value.scope, value.scopeRef);
    if (issue) ctx.addIssue({ code: 'custom', path: ['scopeRef'], message: issue });
  });
export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;

export const updateBudgetSchema = z
  .object({
    name: budgetName.optional(),
    scope: z.enum(BUDGET_SCOPES).optional(),
    scopeRef: budgetScopeRef,
    period: z.enum(BUDGET_PERIODS).optional(),
    limitUsd: budgetLimit.optional(),
    thresholds: budgetThresholds.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: 'At least one field is required',
  });
export type UpdateBudgetInput = z.infer<typeof updateBudgetSchema>;

export const budgetSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(80),
  scope: z.enum(BUDGET_SCOPES),
  scopeRef: z.string().nullable(),
  period: z.enum(BUDGET_PERIODS),
  limitMicroUsd: z.number().int().min(1),
  thresholds: z.array(z.number().int().min(1).max(100)),
  isActive: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Budget = z.infer<typeof budgetSchema>;

export const budgetResponseSchema = z.object({ budget: budgetSchema });
export type BudgetResponse = z.infer<typeof budgetResponseSchema>;

export const budgetListResponseSchema = z.object({ budgets: z.array(budgetSchema) });
export type BudgetListResponse = z.infer<typeof budgetListResponseSchema>;

export const budgetStatusSchema = z.object({
  budget: budgetSchema,
  periodKey: z.string().min(1),
  periodStart: isoDate,
  periodEnd: isoDate,
  spentMicroUsd: z.number().int().min(0),
  remainingMicroUsd: z.number().int(),
  pctUsed: z.number().min(0),
  thresholdsCrossed: z.array(z.number().int().min(1).max(100)),
  nextThresholdPct: z.number().int().min(1).max(100).nullable(),
  status: z.enum(['ok', 'warning', 'over']),
});
export type BudgetStatus = z.infer<typeof budgetStatusSchema>;

export const budgetStatusListResponseSchema = z.object({
  timezone: z.string().min(1),
  generatedAt: isoDateTime,
  budgets: z.array(budgetStatusSchema),
});
export type BudgetStatusListResponse = z.infer<typeof budgetStatusListResponseSchema>;

// ---- alerts ----
export const alertListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type AlertListQuery = z.infer<typeof alertListQuerySchema>;

export const alertEventSchema = z.object({
  id: z.string().uuid(),
  budgetId: z.string().uuid(),
  budgetName: z.string().min(1).max(80),
  thresholdPct: z.number().int().min(1).max(100),
  periodKey: z.string().min(1),
  message: z.string().min(1),
  deliveredAt: isoDateTime,
  createdAt: isoDateTime,
});
export type AlertEvent = z.infer<typeof alertEventSchema>;

export const alertListResponseSchema = z.object({
  alerts: z.array(alertEventSchema),
});
export type AlertListResponse = z.infer<typeof alertListResponseSchema>;
