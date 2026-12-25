import { describe, expect, it } from 'vitest';
import { isoWeekKey, resolveBudgetPeriod } from './budget-period.js';
import { resolveTimeZone } from '../usage/usage-range.js';

describe('isoWeekKey', () => {
  it('returns the ISO week for a regular Friday', () => {
    expect(isoWeekKey('2026-12-25')).toBe('2026-W52');
  });

  it('keeps Monday through Sunday in the same ISO week', () => {
    expect(isoWeekKey('2026-12-21')).toBe('2026-W52');
    expect(isoWeekKey('2026-12-25')).toBe('2026-W52');
    expect(isoWeekKey('2026-12-27')).toBe('2026-W52');
  });

  it('handles the year boundary where early January belongs to the previous ISO year', () => {
    expect(isoWeekKey('2021-01-01')).toBe('2020-W53');
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53');
  });

  it('handles late December belonging to the next ISO year', () => {
    expect(isoWeekKey('2025-12-29')).toBe('2026-W01');
    expect(isoWeekKey('2024-12-30')).toBe('2025-W01');
  });

  it('exposes a 53rd week for a year that has one', () => {
    expect(isoWeekKey('2026-12-28')).toBe('2026-W53');
    expect(isoWeekKey('2020-12-31')).toBe('2020-W53');
  });
});

describe('resolveBudgetPeriod — monthly', () => {
  it('resolves the UTC calendar month', () => {
    const period = resolveBudgetPeriod(
      'monthly',
      'UTC',
      new Date('2026-12-25T10:00:00Z'),
    );
    expect(period).toEqual({
      periodKey: '2026-12',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      startUtc: new Date('2026-12-01T00:00:00.000Z'),
      endExclusiveUtc: new Date('2027-01-01T00:00:00.000Z'),
    });
  });

  it('uses the user local date around year end (Auckland UTC+13)', () => {
    const now = new Date('2026-12-31T23:30:00Z');
    const period = resolveBudgetPeriod('monthly', 'Pacific/Auckland', now);
    expect(period.periodKey).toBe('2027-01');
    expect(period.startDate).toBe('2027-01-01');
    expect(period.endDate).toBe('2027-01-31');
    expect(period.startUtc.toISOString()).toBe('2026-12-31T11:00:00.000Z');
    expect(period.endExclusiveUtc.toISOString()).toBe(
      '2027-01-31T11:00:00.000Z',
    );
  });

  it('keeps the same instant in the previous month (Los Angeles UTC-8)', () => {
    const now = new Date('2026-12-31T23:30:00Z');
    const period = resolveBudgetPeriod('monthly', 'America/Los_Angeles', now);
    expect(period.periodKey).toBe('2026-12');
    expect(period.startDate).toBe('2026-12-01');
    expect(period.endDate).toBe('2026-12-31');
    expect(period.startUtc.toISOString()).toBe('2026-12-01T08:00:00.000Z');
    expect(period.endExclusiveUtc.toISOString()).toBe(
      '2027-01-01T08:00:00.000Z',
    );
  });

  it('falls back to UTC for an invalid timezone', () => {
    const period = resolveBudgetPeriod(
      'monthly',
      resolveTimeZone('Not/AZone'),
      new Date('2026-12-25T10:00:00Z'),
    );
    expect(period.periodKey).toBe('2026-12');
    expect(period.startDate).toBe('2026-12-01');
    expect(period.startUtc.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(
      resolveBudgetPeriod(
        'monthly',
        'Not/AZone',
        new Date('2026-12-25T10:00:00Z'),
      ),
    ).toEqual(period);
  });
});

describe('resolveBudgetPeriod — weekly', () => {
  it('resolves the ISO week in UTC', () => {
    const period = resolveBudgetPeriod(
      'weekly',
      'UTC',
      new Date('2026-12-25T10:00:00Z'),
    );
    expect(period).toEqual({
      periodKey: '2026-W52',
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      startUtc: new Date('2026-12-21T00:00:00.000Z'),
      endExclusiveUtc: new Date('2026-12-28T00:00:00.000Z'),
    });
  });

  it('resolves a week spanning the ISO year boundary', () => {
    const period = resolveBudgetPeriod(
      'weekly',
      'UTC',
      new Date('2025-12-29T10:00:00Z'),
    );
    expect(period.periodKey).toBe('2026-W01');
    expect(period.startDate).toBe('2025-12-29');
    expect(period.endDate).toBe('2026-01-04');
    expect(period.startUtc.toISOString()).toBe('2025-12-29T00:00:00.000Z');
    expect(period.endExclusiveUtc.toISOString()).toBe(
      '2026-01-05T00:00:00.000Z',
    );
  });

  it('uses local Monday-to-Sunday bounds in Pacific/Auckland', () => {
    const period = resolveBudgetPeriod(
      'weekly',
      'Pacific/Auckland',
      new Date('2026-12-25T10:00:00Z'),
    );
    expect(period.periodKey).toBe('2026-W52');
    expect(period.startDate).toBe('2026-12-21');
    expect(period.endDate).toBe('2026-12-27');
    expect(period.startUtc.toISOString()).toBe('2026-12-20T11:00:00.000Z');
    expect(period.endExclusiveUtc.toISOString()).toBe(
      '2026-12-27T11:00:00.000Z',
    );
  });

  it('crosses the Auckland DST fall-back with correct UTC bounds', () => {
    // 2026-04-05 03:00 NZDT falls back to 02:00 NZST; the week starts in NZDT and ends in NZST.
    const period = resolveBudgetPeriod(
      'weekly',
      'Pacific/Auckland',
      new Date('2026-03-31T10:00:00Z'),
    );
    expect(period.periodKey).toBe('2026-W14');
    expect(period.startDate).toBe('2026-03-30');
    expect(period.endDate).toBe('2026-04-05');
    expect(period.startUtc.toISOString()).toBe('2026-03-29T11:00:00.000Z');
    expect(period.endExclusiveUtc.toISOString()).toBe(
      '2026-04-05T12:00:00.000Z',
    );
  });
});
