export const PROVIDERS = ['openrouter', 'openai', 'anthropic'] as const;
export type Provider = (typeof PROVIDERS)[number];

export const USAGE_SOURCES = ['api_sync', 'manual', 'csv'] as const;
export type UsageSource = (typeof USAGE_SOURCES)[number];

export const SUBSCRIPTION_CATEGORIES = ['ai_tool', 'hosting', 'saas', 'other'] as const;
export type SubscriptionCategory = (typeof SUBSCRIPTION_CATEGORIES)[number];

export const BILLING_CYCLES = ['monthly', 'yearly', 'weekly', 'usage'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const BUDGET_SCOPES = ['total', 'provider', 'category'] as const;
export type BudgetScope = (typeof BUDGET_SCOPES)[number];

export const BUDGET_PERIODS = ['monthly', 'weekly'] as const;
export type BudgetPeriod = (typeof BUDGET_PERIODS)[number];
