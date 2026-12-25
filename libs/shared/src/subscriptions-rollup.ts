import type { BillingCycle, SubscriptionCategory } from './enums.js';
import type { SubscriptionRollupResponse } from './dto.js';
import { sumMicroUsd, toMonthlyMicroUsd } from './money.js';

export interface RollupRow {
  category: SubscriptionCategory;
  priceMicroUsd: number;
  billingCycle: BillingCycle;
  isActive: boolean;
}

/**
 * Active-only monthly µUSD rollup shared by the API (server source of truth)
 * and the web store (local fallback when a post-mutation refresh fails).
 */
export function buildSubscriptionRollup(rows: readonly RollupRow[]): SubscriptionRollupResponse {
  const active = rows.filter((row) => row.isActive);
  const monthly = active.map((row) => ({
    category: row.category,
    monthlyMicroUsd: toMonthlyMicroUsd(row.priceMicroUsd, row.billingCycle),
  }));
  const buckets = new Map<SubscriptionCategory, { count: number; values: number[] }>();
  for (const item of monthly) {
    const bucket = buckets.get(item.category) ?? { count: 0, values: [] };
    bucket.count += 1;
    bucket.values.push(item.monthlyMicroUsd);
    buckets.set(item.category, bucket);
  }
  return {
    monthlyTotalMicroUsd: sumMicroUsd(monthly.map((m) => m.monthlyMicroUsd)),
    activeCount: active.length,
    byCategory: [...buckets.entries()]
      .map(([category, bucket]) => ({
        category,
        count: bucket.count,
        monthlyMicroUsd: sumMicroUsd(bucket.values),
      }))
      .sort(
        (a, b) => b.monthlyMicroUsd - a.monthlyMicroUsd || a.category.localeCompare(b.category),
      ),
  };
}
