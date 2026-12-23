import { describe, expect, it } from 'vitest';
import {
  addIsoDays,
  dayKeyInTimeZone,
  DEFAULT_RANGE_DAYS,
  DEFAULT_TIMEZONE,
  MAX_RANGE_DAYS,
  resolveRange,
  resolveTimeZone,
  startOfDayUtc,
  todayInTimeZone,
} from './usage-range.js';

describe('usage-range constants', () => {
  it('exposes documented defaults', () => {
    expect(DEFAULT_RANGE_DAYS).toBe(30);
    expect(MAX_RANGE_DAYS).toBe(366);
    expect(DEFAULT_TIMEZONE).toBe('UTC');
  });
});

describe('addIsoDays', () => {
  it('crosses a year boundary', () => {
    expect(addIsoDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addIsoDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('handles leap days and month boundaries', () => {
    expect(addIsoDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addIsoDays('2028-02-29', 1)).toBe('2028-03-01');
  });
});

describe('dayKeyInTimeZone / todayInTimeZone', () => {
  it('rolls over to the next day in Europe/Moscow', () => {
    const instant = new Date('2026-12-23T23:30:00Z');
    expect(dayKeyInTimeZone(instant, 'Europe/Moscow')).toBe('2026-12-24');
    expect(dayKeyInTimeZone(instant, 'UTC')).toBe('2026-12-23');
    expect(todayInTimeZone(instant, 'America/New_York')).toBe('2026-12-23');
  });
});

describe('startOfDayUtc', () => {
  it('returns midnight UTC for UTC', () => {
    expect(startOfDayUtc('2026-12-23', 'UTC').toISOString()).toBe(
      '2026-12-23T00:00:00.000Z',
    );
  });

  it('returns 05:00Z for America/New_York in standard time', () => {
    expect(startOfDayUtc('2026-12-23', 'America/New_York').toISOString()).toBe(
      '2026-12-23T05:00:00.000Z',
    );
  });

  it('honors the DST transition on 2026-03-08', () => {
    expect(startOfDayUtc('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z',
    );
    expect(startOfDayUtc('2026-03-09', 'America/New_York').toISOString()).toBe(
      '2026-03-09T04:00:00.000Z',
    );
  });
});

describe('resolveTimeZone', () => {
  it('keeps valid IANA zones and falls back to UTC', () => {
    expect(resolveTimeZone('Europe/Moscow')).toBe('Europe/Moscow');
    expect(resolveTimeZone('Not/AZone')).toBe('UTC');
    expect(resolveTimeZone('')).toBe('UTC');
    expect(resolveTimeZone(null)).toBe('UTC');
    expect(resolveTimeZone(undefined)).toBe('UTC');
  });
});

describe('resolveRange', () => {
  const now = new Date('2026-12-23T10:00:00Z');

  it('defaults to the last 30 inclusive days in UTC', () => {
    const range = resolveRange({}, 'UTC', now);
    expect(range.from).toBe('2026-11-24');
    expect(range.to).toBe('2026-12-23');
    expect(range.timezone).toBe('UTC');
    expect(range.startUtc.toISOString()).toBe('2026-11-24T00:00:00.000Z');
    expect(range.endExclusiveUtc.toISOString()).toBe('2026-12-24T00:00:00.000Z');
  });

  it('defaults "today" in the user timezone', () => {
    const lateUtc = new Date('2026-12-23T23:30:00Z');
    const range = resolveRange({}, 'Europe/Moscow', lateUtc);
    expect(range.to).toBe('2026-12-24');
    expect(range.from).toBe('2026-11-25');
    expect(range.startUtc.toISOString()).toBe('2026-11-24T21:00:00.000Z');
    expect(range.endExclusiveUtc.toISOString()).toBe('2026-12-24T21:00:00.000Z');
  });

  it('uses explicit from/to and computes UTC bounds', () => {
    const range = resolveRange(
      { from: '2026-12-01', to: '2026-12-31' },
      'America/New_York',
      now,
    );
    expect(range.from).toBe('2026-12-01');
    expect(range.to).toBe('2026-12-31');
    expect(range.timezone).toBe('America/New_York');
    expect(range.startUtc.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(range.endExclusiveUtc.toISOString()).toBe('2027-01-01T05:00:00.000Z');
  });

  it('falls back to UTC for an invalid timezone', () => {
    const range = resolveRange(
      { from: '2026-12-01', to: '2026-12-02' },
      'Not/AZone',
      now,
    );
    expect(range.timezone).toBe('UTC');
    expect(range.startUtc.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('throws RangeError when from > to', () => {
    expect(() =>
      resolveRange({ from: '2026-12-31', to: '2026-12-01' }, 'UTC', now),
    ).toThrow(RangeError);
  });

  it('throws RangeError for malformed dates', () => {
    expect(() => resolveRange({ from: '2026/12/01' }, 'UTC', now)).toThrow(RangeError);
    expect(() => resolveRange({ to: '2026-12-1' }, 'UTC', now)).toThrow(RangeError);
  });

  it('throws RangeError for impossible calendar dates', () => {
    expect(() => resolveRange({ from: '2026-02-30' }, 'UTC', now)).toThrow(RangeError);
    expect(() => resolveRange({ to: '2026-13-01' }, 'UTC', now)).toThrow(RangeError);
  });

  it('allows exactly MAX_RANGE_DAYS and rejects one day more', () => {
    const max = resolveRange({ from: '2026-01-01', to: '2027-01-01' }, 'UTC', now);
    expect(max.from).toBe('2026-01-01');
    expect(max.to).toBe('2027-01-01');
    expect(() =>
      resolveRange({ from: '2026-01-01', to: '2027-01-02' }, 'UTC', now),
    ).toThrow(RangeError);
  });
});
