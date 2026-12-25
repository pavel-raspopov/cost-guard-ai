import { describe, expect, it } from 'vitest';
import {
  MICRO_USD_PER_USD,
  formatUsd,
  microUsdToUsd,
  pctOf,
  sumMicroUsd,
  toMonthlyMicroUsd,
  toPeriodMicroUsd,
  usdToMicroUsd,
} from './money.js';

describe('usdToMicroUsd', () => {
  it('converts whole dollars', () => {
    expect(usdToMicroUsd('1')).toBe(1_000_000);
    expect(usdToMicroUsd('0')).toBe(0);
  });

  it('converts fractional token-scale costs exactly', () => {
    expect(usdToMicroUsd('0.000002')).toBe(2);
    expect(usdToMicroUsd('12.3401')).toBe(12_340_100);
  });

  it('handles number input via fixed notation', () => {
    expect(usdToMicroUsd(1.5)).toBe(1_500_000);
  });

  it('rejects malformed values', () => {
    expect(() => usdToMicroUsd('abc')).toThrow();
    expect(() => usdToMicroUsd('1.2345678')).toThrow();
    expect(() => usdToMicroUsd('-1')).toThrow();
  });

  it('rejects values beyond the safe micro-dollar range', () => {
    expect(() => usdToMicroUsd('999999999999999999999')).toThrow(/safe micro-dollar range/);
  });
});

describe('microUsdToUsd', () => {
  it('round-trips', () => {
    expect(microUsdToUsd(1_500_000)).toBe('1.500000');
    expect(microUsdToUsd(2)).toBe('0.000002');
    expect(microUsdToUsd(0)).toBe('0.000000');
  });

  it('rejects non-integers', () => {
    expect(() => microUsdToUsd(1.5)).toThrow();
  });
});

describe('formatUsd', () => {
  it('formats dollar-scale with 2 decimals', () => {
    expect(formatUsd(12_340_100)).toBe('$12.34');
    expect(formatUsd(29 * Number(MICRO_USD_PER_USD))).toBe('$29.00');
  });

  it('preserves sub-cent precision with 6 decimals', () => {
    expect(formatUsd(2)).toBe('$0.000002');
  });

  it('compacts above $1k', () => {
    expect(formatUsd(2.5 * 1e9, { compact: true })).toBe('$2.5k');
  });
});

describe('sumMicroUsd', () => {
  it('sums integers', () => {
    expect(sumMicroUsd([1, 2_000_000, 3])).toBe(2_000_004);
  });

  it('rejects floats', () => {
    expect(() => sumMicroUsd([1.5])).toThrow();
  });
});

describe('pctOf', () => {
  it('clamps at 100', () => {
    expect(pctOf(200, 100)).toBe(100);
    expect(pctOf(80, 100)).toBe(80);
  });

  it('handles zero limit', () => {
    expect(pctOf(50, 0)).toBe(0);
  });
});

describe('toMonthlyMicroUsd', () => {
  it('normalizes cycles', () => {
    expect(toMonthlyMicroUsd(12_000_000, 'monthly')).toBe(12_000_000);
    expect(toMonthlyMicroUsd(120_000_000, 'yearly')).toBe(10_000_000);
    const weekly = toMonthlyMicroUsd(100_000, 'weekly');
    expect(weekly).toBe(Math.round((100_000 * 52) / 12));
  });
});

describe('toPeriodMicroUsd', () => {
  it('uses monthly normalization for a monthly period', () => {
    for (const cycle of ['monthly', 'yearly', 'weekly', 'usage'] as const) {
      const price = 12_000_000;
      expect(toPeriodMicroUsd(price, cycle, 'monthly')).toBe(toMonthlyMicroUsd(price, cycle));
    }
  });

  it('normalizes monthly $20 and yearly $120 to a weekly period', () => {
    expect(toPeriodMicroUsd(20_000_000, 'monthly', 'weekly')).toBe(
      Math.round((20_000_000 * 12) / 52),
    );
    expect(toPeriodMicroUsd(120_000_000, 'yearly', 'weekly')).toBe(
      Math.round((10_000_000 * 12) / 52),
    );
  });

  it('rounds per row (monthly first, then weekly)', () => {
    const price = 10_000_001;
    const monthly = Math.round(price / 12);
    expect(toPeriodMicroUsd(price, 'yearly', 'weekly')).toBe(Math.round((monthly * 12) / 52));
  });
});
