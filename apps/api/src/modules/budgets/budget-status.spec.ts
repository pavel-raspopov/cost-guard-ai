import { describe, expect, it } from 'vitest';
import type {
  Budget,
  BudgetPeriod,
  BudgetScope,
  SubscriptionCategory,
} from '@costguard/shared';
import type { ResolvedBudgetPeriod } from './budget-period.js';
import { computeBudgetSpend, evaluateBudgetStatus } from './budget-status.js';

function makeBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Total monthly',
    scope: 'total',
    scopeRef: null,
    period: 'monthly',
    limitMicroUsd: 100_000_000,
    thresholds: [50, 80, 100],
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makePeriod(period: BudgetPeriod = 'monthly'): ResolvedBudgetPeriod {
  return period === 'monthly'
    ? {
        periodKey: '2026-12',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        startUtc: new Date('2026-12-01T00:00:00.000Z'),
        endExclusiveUtc: new Date('2027-01-01T00:00:00.000Z'),
      }
    : {
        periodKey: '2026-W52',
        startDate: '2026-12-21',
        endDate: '2026-12-27',
        startUtc: new Date('2026-12-21T00:00:00.000Z'),
        endExclusiveUtc: new Date('2026-12-28T00:00:00.000Z'),
      };
}

describe('evaluateBudgetStatus — thresholds and status', () => {
  const period = makePeriod('monthly');

  it('reports ok under all thresholds', () => {
    const result = evaluateBudgetStatus(makeBudget(), 40_000_000, period);
    expect(result.budget).toEqual(makeBudget());
    expect(result.periodKey).toBe('2026-12');
    expect(result.periodStart).toBe('2026-12-01');
    expect(result.periodEnd).toBe('2026-12-31');
    expect(result.spentMicroUsd).toBe(40_000_000);
    expect(result.remainingMicroUsd).toBe(60_000_000);
    expect(result.pctUsed).toBe(40);
    expect(result.thresholdsCrossed).toEqual([]);
    expect(result.nextThresholdPct).toBe(50);
    expect(result.status).toBe('ok');
  });

  it('does not cross 80% at one micro-dollar below the boundary', () => {
    const result = evaluateBudgetStatus(makeBudget(), 79_999_999, period);
    expect(result.thresholdsCrossed).toEqual([50]);
    expect(result.nextThresholdPct).toBe(80);
    expect(result.status).toBe('warning');
    expect(result.remainingMicroUsd).toBe(20_000_001);
  });

  it('crosses 80% at the exact boundary', () => {
    const result = evaluateBudgetStatus(makeBudget(), 80_000_000, period);
    expect(result.thresholdsCrossed).toEqual([50, 80]);
    expect(result.nextThresholdPct).toBe(100);
    expect(result.pctUsed).toBe(80);
    expect(result.status).toBe('warning');
  });

  it('is over at exactly 100% of limit', () => {
    const result = evaluateBudgetStatus(makeBudget(), 100_000_000, period);
    expect(result.thresholdsCrossed).toEqual([50, 80, 100]);
    expect(result.nextThresholdPct).toBeNull();
    expect(result.pctUsed).toBe(100);
    expect(result.remainingMicroUsd).toBe(0);
    expect(result.status).toBe('over');
  });

  it('allows negative remaining and status over above the limit', () => {
    const result = evaluateBudgetStatus(makeBudget(), 120_000_000, period);
    expect(result.remainingMicroUsd).toBe(-20_000_000);
    expect(result.pctUsed).toBe(120);
    expect(result.thresholdsCrossed).toEqual([50, 80, 100]);
    expect(result.nextThresholdPct).toBeNull();
    expect(result.status).toBe('over');
  });

  it('supports custom thresholds and sorts them ascending', () => {
    const result = evaluateBudgetStatus(
      makeBudget({ thresholds: [75, 25] }),
      30_000_000,
      period,
    );
    expect(result.thresholdsCrossed).toEqual([25]);
    expect(result.nextThresholdPct).toBe(75);
    expect(result.status).toBe('warning');
  });

  it('rounds pctUsed to 2 decimals', () => {
    const result = evaluateBudgetStatus(
      makeBudget({ limitMicroUsd: 3, thresholds: [50] }),
      1,
      period,
    );
    expect(result.pctUsed).toBe(33.33);
    expect(result.thresholdsCrossed).toEqual([]);
    expect(result.status).toBe('ok');
  });

  it('compares thresholds with exact BigInt math (2/3 vs 66/67)', () => {
    const below = evaluateBudgetStatus(
      makeBudget({ limitMicroUsd: 3, thresholds: [67] }),
      2,
      period,
    );
    expect(below.thresholdsCrossed).toEqual([]);
    expect(below.nextThresholdPct).toBe(67);
    expect(below.status).toBe('ok');

    const at = evaluateBudgetStatus(
      makeBudget({ limitMicroUsd: 3, thresholds: [66, 67] }),
      2,
      period,
    );
    expect(at.thresholdsCrossed).toEqual([66]);
    expect(at.nextThresholdPct).toBe(67);
    expect(at.status).toBe('warning');
  });

  it('handles large safe integer amounts without crashing', () => {
    const limit = 9_000_000_000_000_000;
    const spent = 8_999_999_999_999_999;
    const result = evaluateBudgetStatus(
      makeBudget({ limitMicroUsd: limit }),
      spent,
      period,
    );
    expect(result.status).toBe('warning');
    expect(result.thresholdsCrossed).toEqual([50, 80]);
    expect(result.remainingMicroUsd).toBe(1);
    expect(Number.isFinite(result.pctUsed)).toBe(true);
    expect(result.pctUsed).toBeCloseTo(100, 0);
  });
});

describe('computeBudgetSpend', () => {
  const usageRows = [
    {
      provider: 'openrouter',
      costUsd: '5.000000',
      occurredAt: new Date('2026-12-25T10:00:00Z'),
    },
    {
      provider: 'openai',
      costUsd: '2.000000',
      occurredAt: new Date('2026-12-25T11:00:00Z'),
    },
  ];
  const subscriptions = [
    {
      category: 'ai_tool' as SubscriptionCategory,
      priceMicroUsd: 20_000_000,
      billingCycle: 'monthly' as const,
      isActive: true,
    },
    {
      category: 'saas' as SubscriptionCategory,
      priceMicroUsd: 120_000_000,
      billingCycle: 'yearly' as const,
      isActive: true,
    },
    {
      category: 'ai_tool' as SubscriptionCategory,
      priceMicroUsd: 99_000_000,
      billingCycle: 'monthly' as const,
      isActive: false,
    },
  ];

  function budgetFor(
    scope: BudgetScope,
    scopeRef: string | null,
    period: BudgetPeriod,
  ) {
    return { scope, scopeRef, period };
  }

  it('total monthly sums all usage and active subscriptions normalized to the month', () => {
    const spend = computeBudgetSpend(
      budgetFor('total', null, 'monthly'),
      usageRows,
      subscriptions,
      makePeriod('monthly'),
    );
    expect(spend).toBe(37_000_000);
  });

  it('total weekly normalizes subscriptions per row', () => {
    const spend = computeBudgetSpend(
      budgetFor('total', null, 'weekly'),
      usageRows,
      subscriptions,
      makePeriod('weekly'),
    );
    // usage 5M + 2M; ai_tool 20M monthly -> round(20M*12/52)=4,615,385;
    // saas 120M yearly -> 10M monthly -> round(10M*12/52)=2,307,692; inactive ignored.
    expect(spend).toBe(13_923_077);
  });

  it('provider scope counts only matching usage rows and no subscriptions', () => {
    const spend = computeBudgetSpend(
      budgetFor('provider', 'openrouter', 'monthly'),
      usageRows,
      subscriptions,
      makePeriod('monthly'),
    );
    expect(spend).toBe(5_000_000);
  });

  it('provider scope with no matching rows is zero', () => {
    const spend = computeBudgetSpend(
      budgetFor('provider', 'anthropic', 'monthly'),
      usageRows,
      subscriptions,
      makePeriod('monthly'),
    );
    expect(spend).toBe(0);
  });

  it('category scope counts only active matching subscriptions and no usage', () => {
    const spend = computeBudgetSpend(
      budgetFor('category', 'ai_tool', 'monthly'),
      usageRows,
      subscriptions,
      makePeriod('monthly'),
    );
    expect(spend).toBe(20_000_000);
  });

  it('category weekly normalizes active matching subscriptions', () => {
    const spend = computeBudgetSpend(
      budgetFor('category', 'saas', 'weekly'),
      usageRows,
      subscriptions,
      makePeriod('weekly'),
    );
    expect(spend).toBe(2_307_692);
  });

  it('filters usage rows by [startUtc, endExclusiveUtc)', () => {
    const range = {
      startUtc: new Date('2026-12-01T00:00:00.000Z'),
      endExclusiveUtc: new Date('2027-01-01T00:00:00.000Z'),
    };
    const rows = [
      {
        provider: 'openrouter',
        costUsd: '1.000000',
        occurredAt: new Date('2026-11-30T23:59:59.999Z'),
      },
      {
        provider: 'openrouter',
        costUsd: '2.000000',
        occurredAt: new Date('2026-12-01T00:00:00.000Z'),
      },
      {
        provider: 'openrouter',
        costUsd: '4.000000',
        occurredAt: new Date('2026-12-31T23:59:59.999Z'),
      },
      {
        provider: 'openrouter',
        costUsd: '8.000000',
        occurredAt: new Date('2027-01-01T00:00:00.000Z'),
      },
    ];
    const spend = computeBudgetSpend(
      budgetFor('total', null, 'monthly'),
      rows,
      [],
      range,
    );
    expect(spend).toBe(6_000_000);
  });
});
