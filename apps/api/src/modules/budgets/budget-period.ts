import type { BudgetPeriod } from '@costguard/shared';
import {
  addIsoDays,
  resolveTimeZone,
  startOfDayUtc,
  todayInTimeZone,
} from '../usage/usage-range.js';

export interface ResolvedBudgetPeriod {
  periodKey: string;
  startDate: string;
  endDate: string;
  startUtc: Date;
  endExclusiveUtc: Date;
}

function parseIsoDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

/** ISO 8601 week key `YYYY-Www` (Monday start, ISO week-year) for a YYYY-MM-DD day. */
export function isoWeekKey(day: string): string {
  const date = parseIsoDay(day);
  const weekday = date.getUTCDay() || 7; // Mon=1..Sun=7
  const thursday = new Date(date.getTime());
  thursday.setUTCDate(date.getUTCDate() + 4 - weekday);
  const isoYear = thursday.getUTCFullYear();
  const yearStart = Date.UTC(isoYear, 0, 1);
  const week = Math.ceil(
    ((thursday.getTime() - yearStart) / 86_400_000 + 1) / 7,
  );
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

function monthBounds(day: string): { startDate: string; endDate: string } {
  const [y, m] = day.split('-').map(Number) as [number, number];
  const startDate = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
  const nextMonth =
    m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { startDate, endDate: addIsoDays(nextMonth, -1) };
}

function weekBounds(day: string): { startDate: string; endDate: string } {
  const date = parseIsoDay(day);
  const weekday = date.getUTCDay() || 7;
  const startDate = addIsoDays(day, 1 - weekday);
  return { startDate, endDate: addIsoDays(startDate, 6) };
}

export function resolveBudgetPeriod(
  period: BudgetPeriod,
  timeZone: string,
  now: Date = new Date(),
): ResolvedBudgetPeriod {
  const tz = resolveTimeZone(timeZone);
  const day = todayInTimeZone(now, tz);
  const bounds = period === 'monthly' ? monthBounds(day) : weekBounds(day);
  return {
    periodKey: period === 'monthly' ? day.slice(0, 7) : isoWeekKey(day),
    ...bounds,
    startUtc: startOfDayUtc(bounds.startDate, tz),
    endExclusiveUtc: startOfDayUtc(addIsoDays(bounds.endDate, 1), tz),
  };
}
