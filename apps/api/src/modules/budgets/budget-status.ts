import {
  sumMicroUsd,
  toPeriodMicroUsd,
  usdToMicroUsd,
  type BillingCycle,
  type Budget,
  type BudgetStatus,
  type SubscriptionCategory,
} from '@costguard/shared';
import type { ResolvedBudgetPeriod } from './budget-period.js';

export interface SpendUsageRow {
  provider: string;
  costUsd: string;
  occurredAt: Date;
}

export interface SpendSubscriptionRow {
  category: SubscriptionCategory;
  priceMicroUsd: number;
  billingCycle: BillingCycle;
  isActive: boolean;
}

export function computeBudgetSpend(
  budget: Pick<Budget, 'scope' | 'scopeRef' | 'period'>,
  usageRows: readonly SpendUsageRow[],
  subscriptions: readonly SpendSubscriptionRow[],
  range: Pick<ResolvedBudgetPeriod, 'startUtc' | 'endExclusiveUtc'>,
): number {
  const usage = usageRows
    .filter(
      (row) =>
        row.occurredAt >= range.startUtc &&
        row.occurredAt < range.endExclusiveUtc,
    )
    .filter((row) => {
      if (budget.scope === 'total') return true;
      if (budget.scope === 'provider') return row.provider === budget.scopeRef;
      return false; // category budgets count subscriptions only
    })
    .map((row) => usdToMicroUsd(row.costUsd));

  const subs = subscriptions
    .filter((row) => row.isActive)
    .filter((row) => {
      if (budget.scope === 'total') return true;
      if (budget.scope === 'category') return row.category === budget.scopeRef;
      return false; // provider budgets count usage only
    })
    .map((row) =>
      toPeriodMicroUsd(row.priceMicroUsd, row.billingCycle, budget.period),
    );

  return sumMicroUsd([...usage, ...subs]);
}

function reached(
  spentMicroUsd: number,
  limitMicroUsd: number,
  thresholdPct: number,
): boolean {
  return (
    BigInt(spentMicroUsd) * 100n >= BigInt(limitMicroUsd) * BigInt(thresholdPct)
  );
}

export function evaluateBudgetStatus(
  budget: Budget,
  spentMicroUsd: number,
  period: ResolvedBudgetPeriod,
): BudgetStatus {
  const limit = budget.limitMicroUsd;
  const thresholds = [...budget.thresholds].sort((a, b) => a - b);
  const thresholdsCrossed = thresholds.filter((t) =>
    reached(spentMicroUsd, limit, t),
  );
  const nextThresholdPct =
    thresholds.find((t) => !reached(spentMicroUsd, limit, t)) ?? null;
  const status = reached(spentMicroUsd, limit, 100)
    ? 'over'
    : thresholdsCrossed.length > 0
      ? 'warning'
      : 'ok';
  return {
    budget,
    periodKey: period.periodKey,
    periodStart: period.startDate,
    periodEnd: period.endDate,
    spentMicroUsd,
    remainingMicroUsd: limit - spentMicroUsd,
    pctUsed: Math.round((spentMicroUsd / limit) * 10_000) / 100,
    thresholdsCrossed,
    nextThresholdPct,
    status,
  };
}
