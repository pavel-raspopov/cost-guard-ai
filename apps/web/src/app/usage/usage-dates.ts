import type { UsageAggregatesResponse } from '@costguard/shared';

export type RangePreset = '7d' | '30d' | '90d';
export const RANGE_DAYS: Record<RangePreset, number> = { '7d': 7, '30d': 30, '90d': 90 };

export function resolveTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}

export function dayKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: resolveTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addIsoDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Short table-friendly date in the user's timezone (e.g. "Dec 22"). */
export function formatShortDateInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTimeZone(timeZone),
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function rangeEndingToday(
  days: number,
  timeZone: string,
  now: Date = new Date(),
): { from: string; to: string } {
  const to = dayKeyInTimeZone(now, timeZone);
  return { from: addIsoDays(to, -(days - 1)), to };
}

export function currentMonthRange(
  timeZone: string,
  now: Date = new Date(),
): { from: string; to: string } {
  const to = dayKeyInTimeZone(now, timeZone);
  return { from: `${to.slice(0, 7)}-01`, to };
}

export function presetRange(
  preset: RangePreset,
  timeZone: string,
  now: Date = new Date(),
): { from: string; to: string } {
  return rangeEndingToday(RANGE_DAYS[preset], timeZone, now);
}

export function fillDailySeries(
  byDay: UsageAggregatesResponse['byDay'],
  from: string,
  to: string,
): number[] {
  if (from > to) return [];
  const byDate = new Map(byDay.map((bucket) => [bucket.date, bucket.costMicroUsd]));
  const out: number[] = [];
  for (let date = from; date <= to; date = addIsoDays(date, 1)) {
    out.push(byDate.get(date) ?? 0);
  }
  return out;
}
