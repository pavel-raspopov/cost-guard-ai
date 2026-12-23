import { isValidIsoDate } from '@costguard/shared';

export const DEFAULT_RANGE_DAYS = 30;
export const MAX_RANGE_DAYS = 366;
export const DEFAULT_TIMEZONE = 'UTC';

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimeZone(timeZone: string | null | undefined): string {
  return timeZone && isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
}

export function addIsoDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function dayKeyInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function todayInTimeZone(now: Date, timeZone: string): string {
  return dayKeyInTimeZone(now, timeZone);
}

function tzOffsetMs(instantMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    num('year'),
    num('month') - 1,
    num('day'),
    num('hour'),
    num('minute'),
    num('second'),
  );
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/** UTC instant of local midnight for a YYYY-MM-DD date in an IANA timezone. */
export function startOfDayUtc(isoDate: string, timeZone: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  const naive = Date.UTC(y, m - 1, d, 0, 0, 0);
  const firstGuess = naive - tzOffsetMs(naive, timeZone);
  return new Date(naive - tzOffsetMs(firstGuess, timeZone));
}

export interface ResolvedRange {
  from: string;
  to: string;
  timezone: string;
  startUtc: Date;
  endExclusiveUtc: Date;
}

export function resolveRange(
  input: { from?: string; to?: string },
  timeZone: string,
  now: Date = new Date(),
): ResolvedRange {
  const tz = resolveTimeZone(timeZone);
  const to = input.to ?? todayInTimeZone(now, tz);
  const from = input.from ?? addIsoDays(to, -(DEFAULT_RANGE_DAYS - 1));
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
    throw new RangeError('Dates must be valid YYYY-MM-DD calendar dates');
  }
  if (from > to) {
    throw new RangeError('`from` must be on or before `to`');
  }
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (span + 1 > MAX_RANGE_DAYS) {
    throw new RangeError(`Date range must not exceed ${MAX_RANGE_DAYS} days`);
  }
  return {
    from,
    to,
    timezone: tz,
    startUtc: startOfDayUtc(from, tz),
    endExclusiveUtc: startOfDayUtc(addIsoDays(to, 1), tz),
  };
}
