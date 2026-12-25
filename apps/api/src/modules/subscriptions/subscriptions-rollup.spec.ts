import { describe, expect, it } from 'vitest';
import { subscriptionRollupResponseSchema } from '@costguard/shared';
import {
  buildSubscriptionRollup,
  type RollupRow,
} from './subscriptions-rollup.js';

const row = (over: Partial<RollupRow> = {}): RollupRow => ({
  category: 'ai_tool',
  priceMicroUsd: 20_000_000,
  billingCycle: 'monthly',
  isActive: true,
  ...over,
});

describe('buildSubscriptionRollup', () => {
  it('normalizes monthly/yearly/weekly/usage to µUSD/month and sums exactly', () => {
    const res = buildSubscriptionRollup([
      row({ billingCycle: 'monthly', priceMicroUsd: 20_000_000 }),
      row({ billingCycle: 'yearly', priceMicroUsd: 120_000_000 }), // 10_000_000/mo
      row({
        category: 'hosting',
        billingCycle: 'weekly',
        priceMicroUsd: 12_000_000,
      }), // 52_000_000/mo
      row({
        category: 'saas',
        billingCycle: 'usage',
        priceMicroUsd: 5_000_000,
      }),
    ]);
    expect(res.monthlyTotalMicroUsd).toBe(87_000_000);
    expect(res.activeCount).toBe(4);
    expect(res.byCategory).toEqual([
      { category: 'hosting', count: 1, monthlyMicroUsd: 52_000_000 },
      { category: 'ai_tool', count: 2, monthlyMicroUsd: 30_000_000 },
      { category: 'saas', count: 1, monthlyMicroUsd: 5_000_000 },
    ]);
    expect(subscriptionRollupResponseSchema.parse(res)).toEqual(res);
  });

  it('excludes inactive rows from total, count and byCategory', () => {
    const res = buildSubscriptionRollup([
      row({ isActive: false, priceMicroUsd: 99_000_000 }),
    ]);
    expect(res).toEqual({
      monthlyTotalMicroUsd: 0,
      activeCount: 0,
      byCategory: [],
    });
  });

  it('rounds yearly/weekly normalization per row (shared toMonthlyMicroUsd)', () => {
    const res = buildSubscriptionRollup([
      row({ billingCycle: 'yearly', priceMicroUsd: 10_000_001 }), // round(833333.416) = 833333
    ]);
    expect(res.monthlyTotalMicroUsd).toBe(833_333);
  });

  it('sorts equal category totals alphabetically by category', () => {
    const res = buildSubscriptionRollup([
      row({ category: 'saas', priceMicroUsd: 5_000_000 }),
      row({ category: 'ai_tool', priceMicroUsd: 5_000_000 }),
      row({ category: 'hosting', priceMicroUsd: 5_000_000 }),
    ]);
    expect(res.byCategory.map((c) => c.category)).toEqual([
      'ai_tool',
      'hosting',
      'saas',
    ]);
  });
});
