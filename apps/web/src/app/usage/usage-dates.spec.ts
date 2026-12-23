import { describe, expect, it } from 'vitest';
import {
  addIsoDays,
  currentMonthRange,
  dayKeyInTimeZone,
  fillDailySeries,
  formatShortDateInTimeZone,
  presetRange,
  rangeEndingToday,
  resolveTimeZone,
} from './usage-dates';

describe('usage-dates', () => {
  it('resolves current month in UTC', () => {
    const now = new Date('2026-12-23T10:00:00.000Z');
    expect(currentMonthRange('UTC', now)).toEqual({ from: '2026-12-01', to: '2026-12-23' });
  });

  it('uses the user timezone for day keys (Tokyo New Year rollover)', () => {
    const now = new Date('2026-12-31T23:30:00.000Z');
    expect(dayKeyInTimeZone(now, 'Asia/Tokyo')).toBe('2027-01-01');
    expect(currentMonthRange('Asia/Tokyo', now)).toEqual({
      from: '2027-01-01',
      to: '2027-01-01',
    });
  });

  it('formats short table dates in the user timezone', () => {
    const instant = new Date('2026-12-23T02:00:00.000Z');
    expect(formatShortDateInTimeZone(instant, 'America/Los_Angeles')).toBe('Dec 22');
    expect(formatShortDateInTimeZone(instant, 'UTC')).toBe('Dec 23');
  });

  it('falls back to UTC for invalid timezones', () => {
    expect(resolveTimeZone('Not/AZone')).toBe('UTC');
    expect(resolveTimeZone(null)).toBe('UTC');
  });

  it('builds inclusive preset ranges ending today', () => {
    const now = new Date('2026-12-23T10:00:00.000Z');
    expect(rangeEndingToday(7, 'UTC', now)).toEqual({ from: '2026-12-17', to: '2026-12-23' });
    expect(presetRange('30d', 'UTC', now)).toEqual({ from: '2026-11-24', to: '2026-12-23' });
    expect(presetRange('90d', 'UTC', now)).toEqual({ from: '2026-09-25', to: '2026-12-23' });
    expect(addIsoDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('fills missing days with zero across the inclusive range', () => {
    const byDay = [
      { date: '2026-12-21', costMicroUsd: 1_000_000, transactions: 1 },
      { date: '2026-12-23', costMicroUsd: 2_500_000, transactions: 2 },
    ];
    expect(fillDailySeries(byDay, '2026-12-21', '2026-12-23')).toEqual([1_000_000, 0, 2_500_000]);
    expect(fillDailySeries([], '2026-12-23', '2026-12-21')).toEqual([]);
  });
});
