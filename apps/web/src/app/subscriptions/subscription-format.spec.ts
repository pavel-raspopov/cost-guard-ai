import { describe, expect, it } from 'vitest';
import {
  CATEGORY_LABELS,
  CYCLE_LABELS,
  daysBetween,
  formatRenewalDate,
  priceInputValue,
  renewalInputValue,
  renewalRelative,
} from './subscription-format';

describe('subscription-format', () => {
  it('maps categories and billing cycles to human labels', () => {
    expect(CATEGORY_LABELS).toEqual({
      ai_tool: 'AI tool',
      hosting: 'Hosting',
      saas: 'SaaS',
      other: 'Other',
    });
    expect(CYCLE_LABELS).toEqual({
      monthly: 'Monthly',
      yearly: 'Yearly',
      weekly: 'Weekly',
      usage: 'Usage-based',
    });
  });

  it('formats price input without trailing zeros', () => {
    expect(priceInputValue(20_000_000)).toBe('20');
    expect(priceInputValue(12_500_000)).toBe('12.5');
    expect(priceInputValue(1_000_001)).toBe('1.000001');
    expect(priceInputValue(0)).toBe('0');
  });

  it('extracts the date input value from an ISO datetime or null', () => {
    expect(renewalInputValue('2027-01-06T12:00:00.000Z')).toBe('2027-01-06');
    expect(renewalInputValue(null)).toBe('');
  });

  it('counts whole days between day keys', () => {
    expect(daysBetween('2026-12-25', '2027-01-06')).toBe(12);
    expect(daysBetween('2026-12-25', '2026-12-25')).toBe(0);
    expect(daysBetween('2026-12-25', '2026-12-22')).toBe(-3);
  });

  it('formats the stored renewal calendar day in any timezone (year only when different)', () => {
    const now = new Date('2026-12-25T12:00:00.000Z');
    expect(formatRenewalDate('2027-01-06T12:00:00.000Z', 'UTC', now)).toBe('Jan 6, 2027');
    expect(formatRenewalDate('2026-12-28T12:00:00.000Z', 'UTC', now)).toBe('Dec 28');
    // UTC+13 at noon UTC is already the next day; the renewal day must not shift.
    expect(formatRenewalDate('2027-01-06T12:00:00.000Z', 'Pacific/Auckland', now)).toBe(
      'Jan 6, 2027',
    );
    expect(formatRenewalDate('2026-12-28T12:00:00.000Z', 'Pacific/Auckland', now)).toBe('Dec 28');
    expect(formatRenewalDate('2026-12-28T12:00:00.000Z', 'Pacific/Honolulu', now)).toBe('Dec 28');
    expect(formatRenewalDate('not-a-date', 'UTC', now)).toBe('not-a-date');
  });

  it('computes relative renewal days from the user-local today against the stored day', () => {
    const now = new Date('2026-12-25T12:00:00.000Z'); // Dec 26 01:00 in Auckland
    expect(renewalRelative('2026-12-25T12:00:00.000Z', 'UTC', now)).toBe('today');
    expect(renewalRelative('2026-12-25T12:00:00.000Z', 'Pacific/Auckland', now)).toBe(
      'overdue by 1 day',
    );
    expect(renewalRelative('2027-01-06T12:00:00.000Z', 'Pacific/Auckland', now)).toBe('in 11 days');
  });

  it('formats relative renewal text (today/tomorrow/in N days/overdue)', () => {
    const now = new Date('2026-12-25T12:00:00.000Z');
    expect(renewalRelative('2026-12-25T12:00:00.000Z', 'UTC', now)).toBe('today');
    expect(renewalRelative('2026-12-26T12:00:00.000Z', 'UTC', now)).toBe('tomorrow');
    expect(renewalRelative('2027-01-06T12:00:00.000Z', 'UTC', now)).toBe('in 12 days');
    expect(renewalRelative('2026-12-24T12:00:00.000Z', 'UTC', now)).toBe('overdue by 1 day');
    expect(renewalRelative('2026-12-22T12:00:00.000Z', 'UTC', now)).toBe('overdue by 3 days');
    expect(renewalRelative('not-a-date', 'UTC', now)).toBe('');
  });
});
