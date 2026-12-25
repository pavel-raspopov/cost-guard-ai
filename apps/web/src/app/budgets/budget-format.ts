import {
  BUDGET_PERIODS,
  BUDGET_SCOPES,
  PROVIDERS,
  type BudgetPeriod,
  type BudgetScope,
  type BudgetStatus,
  type Provider,
  type SubscriptionCategory,
} from '@costguard/shared';
import { CATEGORY_LABELS, priceInputValue } from '../subscriptions/subscription-format';
import { dayKeyInTimeZone, resolveTimeZone } from '../usage/usage-dates';

export const SCOPE_LABELS: Record<BudgetScope, string> = {
  total: 'All spend',
  provider: 'Provider',
  category: 'Category',
};
export const SCOPE_OPTIONS = BUDGET_SCOPES.map((value) => ({ value, label: SCOPE_LABELS[value] }));

export const PERIOD_LABELS: Record<BudgetPeriod, string> = {
  monthly: 'Monthly',
  weekly: 'Weekly',
};
export const PERIOD_OPTIONS = BUDGET_PERIODS.map((value) => ({
  value,
  label: PERIOD_LABELS[value],
}));

export const PROVIDER_LABELS: Record<Provider, string> = {
  openrouter: 'OpenRouter',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
};
export const PROVIDER_OPTIONS = PROVIDERS.map((value) => ({
  value,
  label: PROVIDER_LABELS[value],
}));

export const STATUS_LABELS: Record<BudgetStatus['status'], string> = {
  ok: 'On track',
  warning: 'Warning',
  over: 'Over budget',
};
export const STATUS_TONES: Record<BudgetStatus['status'], 'accent' | 'warn' | 'danger'> = {
  ok: 'accent',
  warning: 'warn',
  over: 'danger',
};

function isProvider(value: string): value is Provider {
  return value in PROVIDER_LABELS;
}
function isCategory(value: string): value is SubscriptionCategory {
  return value in CATEGORY_LABELS;
}

export function scopeRefLabel(scope: BudgetScope, scopeRef: string | null): string {
  if (!scopeRef) return '';
  if (scope === 'provider') return isProvider(scopeRef) ? PROVIDER_LABELS[scopeRef] : scopeRef;
  if (scope === 'category') return isCategory(scopeRef) ? CATEGORY_LABELS[scopeRef] : scopeRef;
  return '';
}

/** "All spend" | "Provider · OpenRouter" | "Category · AI tool". */
export function scopeLabel(scope: BudgetScope, scopeRef: string | null): string {
  const ref = scopeRefLabel(scope, scopeRef);
  return ref ? `${SCOPE_LABELS[scope]} · ${ref}` : SCOPE_LABELS[scope];
}

/** Prefill a USD limit input from integer µUSD without trailing zeros ("100", "12.5"). */
export function limitInputValue(microUsd: number): string {
  return priceInputValue(microUsd);
}

export function thresholdsInputValue(thresholds: readonly number[]): string {
  return [...thresholds].join(', ');
}

/**
 * Parse a comma/whitespace-separated thresholds string into raw integer percentages.
 * Returns null for empty input or non-integer tokens; range/uniqueness are enforced by the shared schema.
 */
export function parseThresholdsInput(raw: string): number[] | null {
  const tokens = raw.split(/[,\s]+/).filter((token) => token.length > 0);
  if (tokens.length === 0) return null;
  const values: number[] = [];
  for (const token of tokens) {
    if (!/^\d{1,3}$/.test(token)) return null;
    values.push(Number(token));
  }
  return values;
}

function dayLabel(day: string, includeYear: boolean): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  }).format(date);
}

/** Format calendar day bounds in UTC (no timezone shift): "Dec 1 – Dec 31", year added when outside the user's current year. */
export function formatPeriodRange(
  startDay: string,
  endDay: string,
  timeZone: string,
  now: Date = new Date(),
): string {
  const tz = resolveTimeZone(timeZone);
  const currentYear = dayKeyInTimeZone(now, tz).slice(0, 4);
  const startYear = startDay.slice(0, 4);
  const endYear = endDay.slice(0, 4);
  const start = dayLabel(startDay, startYear !== currentYear);
  const end = dayLabel(endDay, endYear !== currentYear);
  if (!start || !end) return `${startDay} – ${endDay}`;
  return `${start} – ${end}`;
}

/** Short alert timestamp in the user's timezone: "Dec 25, 14:30". */
export function formatAlertTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTimeZone(timeZone),
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}
