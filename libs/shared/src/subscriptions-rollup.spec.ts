import { describe, expect, it } from 'vitest';
import { buildSubscriptionRollup } from './subscriptions-rollup.js';

const row = (over: Partial<Parameters<typeof buildSubscriptionRollup>[0][number]>) => ({
  category: 'ai_tool' as const,
  priceMicroUsd: 20_000_000,
  billingCycle: 'monthly' as const,
  isActive: true,
  ...over,
});

describe('buildSubscriptionRollup', () => {
  it('normalizes monthly/yearly/weekly/usage to µUSD/month and sums exactly', () => {
    const res = buildSubscriptionRollup([
      row({ billingCycle: 'monthly', priceMicroUsd: 20_000_000 }),
      row({ billingCycle: 'yearly', priceMicroUsd: 120_000_000 }), // 10_000_000/mo
      row({ category: 'hosting', billingCycle: 'weekly', priceMicroUsd: 12_000_000 }), // 52_000_000/mo
      row({ category: 'saas', billingCycle: 'usage', priceMicroUsd: 5_000_000 }),
    ]);
    expect(res.monthlyTotalMicroUsd).toBe(87_000_000);
    expect(res.activeCount).toBe(4);
    expect(res.byCategory).toEqual([
      { category: 'hosting', count: 1, monthlyMicroUsd: 52_000_000 },
      { category: 'ai_tool', count: 2, monthlyMicroUsd: 30_000_000 },
      { category: 'saas', count: 1, monthlyMicroUsd: 5_000_000 },
    ]);
  });

  it('excludes inactive rows from total, count and byCategory', () => {
    const res = buildSubscriptionRollup([row({ isActive: false, priceMicroUsd: 99_000_000 })]);
    expect(res).toEqual({ monthlyTotalMicroUsd: 0, activeCount: 0, byCategory: [] });
  });

  it('rounds yearly/weekly normalization per row (shared toMonthlyMicroUsd)', () => {
    const res = buildSubscriptionRollup([
      row({ billingCycle: 'yearly', priceMicroUsd: 10_000_001 }), // round(833333.416) = 833333
    ]);
    expect(res.monthlyTotalMicroUsd).toBe(833_333);
  });
});
