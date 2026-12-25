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

/**
 * Calendar day of a date-only renewal value (API anchors it at 12:00:00Z).
 * The stored calendar day is authoritative; timezone conversion would shift it
 * by a day for UTC+12…UTC+14 users.
 */
function renewalDayKey(iso: string): string | null {
  if (!parseDate(iso)) return null;
  const day = iso.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && parseDate(`${day}T12:00:00.000Z`) ? day : null;
}

/** Short table date for the stored calendar day; year included only when it differs from `now` in the user's timezone. */
export function formatRenewalDate(iso: string, timeZone: string, now: Date = new Date()): string {
  const day = renewalDayKey(iso);
  if (!day) return iso;
  const tz = resolveTimeZone(timeZone);
  const sameYear = day.slice(0, 4) === dayKeyInTimeZone(now, tz).slice(0, 4);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(new Date(`${day}T12:00:00.000Z`));
}

/** Relative renewal text ("today", "tomorrow", "in 12 days", "overdue by 3 days") against the user's local today. */
export function renewalRelative(iso: string, timeZone: string, now: Date = new Date()): string {
  const day = renewalDayKey(iso);
  if (!day) return '';
  const tz = resolveTimeZone(timeZone);
  const days = daysBetween(dayKeyInTimeZone(now, tz), day);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days > 0) return `in ${days} days`;
  if (days === -1) return 'overdue by 1 day';
  return `overdue by ${Math.abs(days)} days`;
}
