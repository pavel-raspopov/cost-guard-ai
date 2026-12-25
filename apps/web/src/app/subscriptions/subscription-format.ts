import { microUsdToUsd, type BillingCycle, type SubscriptionCategory } from '@costguard/shared';
import { dayKeyInTimeZone, resolveTimeZone } from '../usage/usage-dates';

export const CATEGORY_LABELS: Record<SubscriptionCategory, string> = {
  ai_tool: 'AI tool',
  hosting: 'Hosting',
  saas: 'SaaS',
  other: 'Other',
};

export const CYCLE_LABELS: Record<BillingCycle, string> = {
  monthly: 'Monthly',
  yearly: 'Yearly',
  weekly: 'Weekly',
  usage: 'Usage-based',
};

export const CATEGORY_OPTIONS = (Object.keys(CATEGORY_LABELS) as SubscriptionCategory[]).map(
  (value) => ({ value, label: CATEGORY_LABELS[value] }),
);

export const CYCLE_OPTIONS = (Object.keys(CYCLE_LABELS) as BillingCycle[]).map((value) => ({
  value,
  label: CYCLE_LABELS[value],
}));

/** Price input prefill from integer µUSD without trailing zeros ("20", "12.5", "1.000001"). */
export function priceInputValue(microUsd: number): string {
  return microUsdToUsd(microUsd)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
}

/** `<input type="date">` value from an ISO datetime or null (date-only, anchored at noon UTC). */
export function renewalInputValue(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

/** Whole-day distance between two YYYY-MM-DD day keys. */
export function daysBetween(fromDay: string, toDay: string): number {
  const from = Date.parse(`${fromDay}T00:00:00.000Z`);
  const to = Date.parse(`${toDay}T00:00:00.000Z`);
  return Math.round((to - from) / 86_400_000);
}

function parseDate(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Short table date in the user's timezone; year included only when it differs from `now`. */
export function formatRenewalDate(iso: string, timeZone: string, now: Date = new Date()): string {
  const date = parseDate(iso);
  if (!date) return iso;
  const tz = resolveTimeZone(timeZone);
  const sameYear = dayKeyInTimeZone(date, tz).slice(0, 4) === dayKeyInTimeZone(now, tz).slice(0, 4);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
}

/** Relative renewal text ("today", "tomorrow", "in 12 days", "overdue by 3 days"). */
export function renewalRelative(iso: string, timeZone: string, now: Date = new Date()): string {
  const date = parseDate(iso);
  if (!date) return '';
  const tz = resolveTimeZone(timeZone);
  const days = daysBetween(dayKeyInTimeZone(now, tz), dayKeyInTimeZone(date, tz));
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days > 0) return `in ${days} days`;
  if (days === -1) return 'overdue by 1 day';
  return `overdue by ${Math.abs(days)} days`;
}
