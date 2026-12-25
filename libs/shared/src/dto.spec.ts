import { describe, expect, it } from 'vitest';
import {
  alertEventSchema,
  alertListQuerySchema,
  alertListResponseSchema,
  authUserSchema,
  budgetListResponseSchema,
  budgetResponseSchema,
  budgetSchema,
  budgetStatusListResponseSchema,
  budgetStatusSchema,
  connectionListResponseSchema,
  connectionResponseSchema,
  connectionSchema,
  createBudgetSchema,
  createSubscriptionSchema,
  createUsageEntrySchema,
  loginSchema,
  registerSchema,
  subscriptionListResponseSchema,
  subscriptionResponseSchema,
  subscriptionRollupResponseSchema,
  syncConnectionResponseSchema,
  telegramAuthResponseSchema,
  updateBudgetSchema,
  updateSubscriptionSchema,
  usageAggregatesResponseSchema,
  usageEntryResponseSchema,
  usageEntrySchema,
  usageListQuerySchema,
  usageListResponseSchema,
  usageRangeQuerySchema,
  userResponseSchema,
} from './dto.js';

const UUID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';

describe('registerSchema', () => {
  it('accepts a valid email and password', () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'longenough1',
    });
    expect(result.success).toBe(true);
  });

  it('normalizes email case and surrounding whitespace', () => {
    const result = registerSchema.safeParse({
      email: '  Dev@Example.COM  ',
      password: 'longenough1',
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe('dev@example.com');
  });

  it('rejects an invalid email', () => {
    const result = registerSchema.safeParse({
      email: 'not-an-email',
      password: 'longenough1',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a password shorter than 8 characters', () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'short',
    });
    expect(result.success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('accepts email with a non-empty password', () => {
    const result = loginSchema.safeParse({
      email: 'user@example.com',
      password: 'x',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an empty password', () => {
    const result = loginSchema.safeParse({
      email: 'user@example.com',
      password: '',
    });
    expect(result.success).toBe(false);
  });
});

describe('authUserSchema', () => {
  it('accepts a web user', () => {
    const result = authUserSchema.safeParse({
      id: UUID,
      email: 'user@example.com',
      currency: 'usd',
      timezone: 'UTC',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a telegram-only user with null email', () => {
    const result = authUserSchema.safeParse({
      id: UUID,
      email: null,
      currency: 'usd',
      timezone: 'UTC',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a non-uuid id', () => {
    const result = authUserSchema.safeParse({
      id: 'abc',
      email: null,
      currency: 'usd',
      timezone: 'UTC',
    });
    expect(result.success).toBe(false);
  });
});

describe('userResponseSchema', () => {
  const user = {
    id: UUID,
    email: ['dev', 'example.com'].join('@'),
    currency: 'usd',
    timezone: 'UTC',
  };

  it('accepts a user without a token (web cookie-only contract)', () => {
    const result = userResponseSchema.safeParse({ user });
    expect(result.success).toBe(true);
  });

  it('strips a legacy token from the parsed response', () => {
    const result = userResponseSchema.safeParse({ user, token: 'jwt-value' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect('token' in result.data).toBe(false);
    }
  });
});

describe('telegramAuthResponseSchema', () => {
  const user = {
    id: UUID,
    email: null,
    currency: 'usd',
    timezone: 'UTC',
  };

  it('accepts a user plus the in-memory Bearer token', () => {
    const result = telegramAuthResponseSchema.safeParse({ user, token: 'jwt-value' });
    expect(result.success).toBe(true);
  });

  it('requires the token', () => {
    const result = telegramAuthResponseSchema.safeParse({ user });
    expect(result.success).toBe(false);
  });
});

describe('connection schemas', () => {
  const connection = {
    id: UUID,
    provider: 'openrouter',
    label: 'My OpenRouter key',
    lastSnapshotUsageMicroUsd: 12_340_000,
    lastSyncedAt: '2026-12-23T10:00:00.000Z',
    isActive: true,
    createdAt: '2026-12-23T09:00:00.000Z',
  };

  it('accepts a connection, including null first-sync fields', () => {
    expect(connectionSchema.safeParse(connection).success).toBe(true);
    expect(
      connectionSchema.safeParse({
        ...connection,
        lastSnapshotUsageMicroUsd: null,
        lastSyncedAt: null,
      }).success,
    ).toBe(true);
  });

  it('strips secret material from a connection response', () => {
    const result = connectionResponseSchema.safeParse({
      connection: { ...connection, apiKey: 'sk-or-secret', encryptedApiKey: 'v1.x' },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect('apiKey' in result.data.connection).toBe(false);
      expect('encryptedApiKey' in result.data.connection).toBe(false);
    }
  });

  it('rejects negative or fractional micro-USD snapshot values', () => {
    expect(
      connectionSchema.safeParse({ ...connection, lastSnapshotUsageMicroUsd: -1 }).success,
    ).toBe(false);
    expect(
      connectionSchema.safeParse({ ...connection, lastSnapshotUsageMicroUsd: 1.5 }).success,
    ).toBe(false);
  });

  it('validates the list wrapper and sync response shapes', () => {
    expect(connectionListResponseSchema.safeParse({ connections: [connection] }).success).toBe(
      true,
    );
    expect(connectionListResponseSchema.safeParse({ connections: 'nope' }).success).toBe(false);
    expect(
      syncConnectionResponseSchema.safeParse({
        connection,
        synced: true,
        deltaMicroUsd: 500_000,
      }).success,
    ).toBe(true);
    expect(
      syncConnectionResponseSchema.safeParse({
        connection,
        synced: false,
        deltaMicroUsd: -1,
      }).success,
    ).toBe(false);
  });
});

describe('createUsageEntrySchema', () => {
  const base = { provider: 'openai' as const, costUsd: '1.250000' };

  it('rejects zero cost strings', () => {
    expect(createUsageEntrySchema.safeParse({ ...base, costUsd: '0' }).success).toBe(false);
    expect(createUsageEntrySchema.safeParse({ ...base, costUsd: '0.000000' }).success).toBe(false);
  });

  it('accepts the smallest positive cost and defaults source to manual', () => {
    const result = createUsageEntrySchema.safeParse({ ...base, costUsd: '0.000001' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.source).toBe('manual');
  });
});

describe('usage entry schemas', () => {
  const entry = {
    id: UUID,
    connectionId: null,
    provider: 'openai',
    model: 'gpt-4o-mini',
    source: 'manual',
    tokensPrompt: 100,
    tokensCompletion: 50,
    costMicroUsd: 1_250_000,
    occurredAt: '2026-12-23T12:00:00.000Z',
    note: null,
    createdAt: '2026-12-23T12:00:01.000Z',
  };

  it('accepts a full entry and strips unknown fields like dedupeHash', () => {
    const result = usageEntrySchema.safeParse({ ...entry, dedupeHash: 'abc' });
    expect(result.success).toBe(true);
    if (result.success) expect('dedupeHash' in result.data).toBe(false);
  });

  it('rejects a non-integer costMicroUsd', () => {
    expect(usageEntrySchema.safeParse({ ...entry, costMicroUsd: 1.5 }).success).toBe(false);
  });

  it('wraps entries in response envelopes', () => {
    expect(usageEntryResponseSchema.safeParse({ transaction: entry }).success).toBe(true);
    expect(usageListResponseSchema.safeParse({ transactions: [entry], total: 1 }).success).toBe(
      true,
    );
  });

  it('rejects a negative list total', () => {
    expect(usageListResponseSchema.safeParse({ transactions: [], total: -1 }).success).toBe(false);
  });
});

describe('usageAggregatesResponseSchema', () => {
  it('accepts all buckets including a null model', () => {
    const result = usageAggregatesResponseSchema.safeParse({
      range: { from: '2026-12-01', to: '2026-12-31', timezone: 'UTC' },
      totals: {
        costMicroUsd: 1_750_000,
        transactions: 2,
        tokensPrompt: 300,
        tokensCompletion: 150,
      },
      byDay: [{ date: '2026-12-23', costMicroUsd: 1_750_000, transactions: 2 }],
      byModel: [
        { model: 'gpt-4o-mini', provider: 'openai', costMicroUsd: 1_250_000, transactions: 1 },
        { model: null, provider: 'openrouter', costMicroUsd: 500_000, transactions: 1 },
      ],
      byProvider: [
        { provider: 'openai', costMicroUsd: 1_250_000, transactions: 1 },
        { provider: 'openrouter', costMicroUsd: 500_000, transactions: 1 },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects a bad provider in a bucket', () => {
    expect(
      usageAggregatesResponseSchema.safeParse({
        range: { from: '2026-12-01', to: '2026-12-31', timezone: 'UTC' },
        totals: { costMicroUsd: 0, transactions: 0, tokensPrompt: 0, tokensCompletion: 0 },
        byDay: [],
        byModel: [],
        byProvider: [{ provider: 'nope', costMicroUsd: 0, transactions: 0 }],
      }).success,
    ).toBe(false);
  });
});

describe('usage query schemas', () => {
  it('applies list defaults', () => {
    expect(usageListQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 });
  });

  it('coerces string query params', () => {
    const parsed = usageListQuerySchema.parse({
      limit: '10',
      offset: '5',
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(parsed).toEqual({
      limit: 10,
      offset: 5,
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('rejects out-of-bounds pagination and bad providers', () => {
    expect(usageListQuerySchema.safeParse({ limit: '201' }).success).toBe(false);
    expect(usageListQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(usageListQuerySchema.safeParse({ offset: '-1' }).success).toBe(false);
    expect(usageListQuerySchema.safeParse({ provider: 'nope' }).success).toBe(false);
  });

  it('rejects an inverted date range', () => {
    expect(usageListQuerySchema.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(
      false,
    );
    expect(usageRangeQuerySchema.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(
      false,
    );
    expect(usageRangeQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-01' }).success).toBe(
      true,
    );
  });
});

describe('subscription schemas', () => {
  const SUB = {
    id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
    name: 'Cursor Pro',
    vendor: 'Anysphere',
    category: 'ai_tool',
    priceMicroUsd: 20_000_000,
    monthlyMicroUsd: 20_000_000,
    currency: 'usd',
    billingCycle: 'monthly',
    nextRenewalAt: '2027-01-06T12:00:00.000Z',
    isActive: true,
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
  };

  it('createSubscriptionSchema trims name/vendor and applies defaults', () => {
    const res = createSubscriptionSchema.parse({
      name: '  Cursor Pro  ',
      vendor: '  Anysphere ',
      category: 'ai_tool',
      priceUsd: '20.00',
      billingCycle: 'monthly',
    });
    expect(res).toMatchObject({
      name: 'Cursor Pro',
      vendor: 'Anysphere',
      currency: 'usd',
      isActive: true,
    });
  });

  it('createSubscriptionSchema rejects zero price, bad category/cycle/date', () => {
    const base = { name: 'X', category: 'ai_tool', priceUsd: '1.00', billingCycle: 'monthly' };
    expect(createSubscriptionSchema.safeParse({ ...base, priceUsd: '0' }).success).toBe(false);
    expect(createSubscriptionSchema.safeParse({ ...base, priceUsd: '-1' }).success).toBe(false);
    expect(createSubscriptionSchema.safeParse({ ...base, priceUsd: '1.1234567' }).success).toBe(
      false,
    );
    expect(createSubscriptionSchema.safeParse({ ...base, category: 'nope' }).success).toBe(false);
    expect(createSubscriptionSchema.safeParse({ ...base, billingCycle: 'daily' }).success).toBe(
      false,
    );
    expect(
      createSubscriptionSchema.safeParse({ ...base, nextRenewalAt: '2026-02-30' }).success,
    ).toBe(false);
    expect(createSubscriptionSchema.safeParse({ ...base, currency: 'eur' }).success).toBe(false);
  });

  it('updateSubscriptionSchema is partial, allows null clears, rejects empty patch', () => {
    expect(updateSubscriptionSchema.safeParse({}).success).toBe(false);
    const res = updateSubscriptionSchema.parse({ nextRenewalAt: null, isActive: false });
    expect(res).toEqual({ nextRenewalAt: null, isActive: false });
    // defaults from create must NOT leak into a partial patch
    expect(updateSubscriptionSchema.parse({ name: 'Renamed' })).toEqual({ name: 'Renamed' });
    expect(updateSubscriptionSchema.safeParse({ priceUsd: '0' }).success).toBe(false);
  });

  it('response schemas parse envelopes and reject negative money', () => {
    expect(subscriptionResponseSchema.parse({ subscription: SUB }).subscription.id).toBe(SUB.id);
    expect(
      subscriptionListResponseSchema.parse({ subscriptions: [SUB] }).subscriptions,
    ).toHaveLength(1);
    expect(
      subscriptionResponseSchema.safeParse({ subscription: { ...SUB, monthlyMicroUsd: -1 } })
        .success,
    ).toBe(false);
    const rollup = {
      monthlyTotalMicroUsd: 20_000_000,
      activeCount: 1,
      byCategory: [{ category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 }],
    };
    expect(subscriptionRollupResponseSchema.parse(rollup)).toEqual(rollup);
  });
});

describe('budget schemas', () => {
  const BUDGET = {
    id: UUID,
    name: 'AI spend',
    scope: 'total',
    scopeRef: null,
    period: 'monthly',
    limitMicroUsd: 100_000_000,
    thresholds: [50, 80, 100],
    isActive: true,
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
  };

  const createBase = {
    name: '  AI spend  ',
    scope: 'total' as const,
    period: 'monthly' as const,
    limitUsd: '100.00',
  };

  it('createBudgetSchema trims name and applies defaults', () => {
    const res = createBudgetSchema.parse(createBase);
    expect(res).toMatchObject({
      name: 'AI spend',
      thresholds: [50, 80, 100],
      isActive: true,
    });
  });

  it('createBudgetSchema sorts thresholds and rejects invalid arrays', () => {
    expect(
      createBudgetSchema.parse({ ...createBase, thresholds: [100, 50, 75] }).thresholds,
    ).toEqual([50, 75, 100]);
    expect(createBudgetSchema.safeParse({ ...createBase, thresholds: [] }).success).toBe(false);
    expect(createBudgetSchema.safeParse({ ...createBase, thresholds: [50, 50] }).success).toBe(
      false,
    );
    expect(createBudgetSchema.safeParse({ ...createBase, thresholds: [0] }).success).toBe(false);
    expect(createBudgetSchema.safeParse({ ...createBase, thresholds: [101] }).success).toBe(false);
    expect(createBudgetSchema.safeParse({ ...createBase, thresholds: [50.5] }).success).toBe(false);
    expect(
      createBudgetSchema.safeParse({
        ...createBase,
        thresholds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      }).success,
    ).toBe(false);
  });

  it('createBudgetSchema validates limitUsd', () => {
    expect(createBudgetSchema.safeParse({ ...createBase, limitUsd: '0' }).success).toBe(false);
    expect(createBudgetSchema.safeParse({ ...createBase, limitUsd: '100.00' }).success).toBe(true);
    expect(createBudgetSchema.safeParse({ ...createBase, limitUsd: '1.1234567' }).success).toBe(
      false,
    );
  });

  it('createBudgetSchema validates scope/scopeRef combos and trims scopeRef', () => {
    expect(createBudgetSchema.safeParse({ ...createBase, scopeRef: null }).success).toBe(true);
    expect(createBudgetSchema.safeParse({ ...createBase, scopeRef: 'openrouter' }).success).toBe(
      false,
    );

    expect(createBudgetSchema.safeParse({ ...createBase, scope: 'provider' }).success).toBe(false);
    expect(
      createBudgetSchema.parse({ ...createBase, scope: 'provider', scopeRef: ' openrouter ' })
        .scopeRef,
    ).toBe('openrouter');
    expect(
      createBudgetSchema.safeParse({
        ...createBase,
        scope: 'provider',
        scopeRef: 'nope',
      }).success,
    ).toBe(false);

    expect(
      createBudgetSchema.safeParse({ ...createBase, scope: 'category', scopeRef: 'ai_tool' })
        .success,
    ).toBe(true);
    expect(
      createBudgetSchema.safeParse({
        ...createBase,
        scope: 'category',
        scopeRef: 'openrouter',
      }).success,
    ).toBe(false);
  });

  it('updateBudgetSchema is partial, rejects empty patch, and leaks no create defaults', () => {
    expect(updateBudgetSchema.safeParse({}).success).toBe(false);
    expect(updateBudgetSchema.parse({ name: 'Renamed' })).toEqual({ name: 'Renamed' });
    expect(updateBudgetSchema.parse({ thresholds: [80, 50] })).toEqual({ thresholds: [50, 80] });
    expect(updateBudgetSchema.safeParse({ limitUsd: '0' }).success).toBe(false);
    expect(updateBudgetSchema.parse({ isActive: false })).toEqual({ isActive: false });
    expect(updateBudgetSchema.safeParse({ scope: 'provider' }).success).toBe(true);
  });

  it('budget response schemas parse envelopes', () => {
    expect(budgetSchema.parse(BUDGET)).toEqual(BUDGET);
    expect(budgetResponseSchema.parse({ budget: BUDGET }).budget.id).toBe(BUDGET.id);
    expect(budgetListResponseSchema.parse({ budgets: [BUDGET] }).budgets).toHaveLength(1);
    expect(budgetSchema.safeParse({ ...BUDGET, limitMicroUsd: -1 }).success).toBe(false);
  });

  it('budgetStatusSchema parses a status item and validates money/status fields', () => {
    const status = {
      budget: BUDGET,
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      spentMicroUsd: 120_000_000,
      remainingMicroUsd: -20_000_000,
      pctUsed: 120,
      thresholdsCrossed: [50, 80, 100],
      nextThresholdPct: null,
      status: 'over' as const,
    };
    expect(budgetStatusSchema.parse(status)).toEqual(status);
    expect(budgetStatusSchema.safeParse({ ...status, nextThresholdPct: 50 }).success).toBe(true);
    expect(budgetStatusSchema.safeParse({ ...status, spentMicroUsd: -1 }).success).toBe(false);
    expect(
      budgetStatusSchema.safeParse({ ...status, budget: { ...BUDGET, limitMicroUsd: -1 } }).success,
    ).toBe(false);
    expect(budgetStatusSchema.safeParse({ ...status, status: 'critical' }).success).toBe(false);
  });

  it('budgetStatusListResponseSchema parses the status envelope', () => {
    const envelope = {
      timezone: 'UTC',
      generatedAt: '2026-12-25T10:00:00.000Z',
      budgets: [
        {
          budget: BUDGET,
          periodKey: '2026-12',
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          spentMicroUsd: 40_000_000,
          remainingMicroUsd: 60_000_000,
          pctUsed: 40,
          thresholdsCrossed: [],
          nextThresholdPct: 50,
          status: 'ok' as const,
        },
      ],
    };
    expect(budgetStatusListResponseSchema.parse(envelope)).toEqual(envelope);
  });
});

describe('alert schemas', () => {
  const ALERT = {
    id: UUID,
    budgetId: '6a1d3f9b-2c4e-4d6f-8a70-9b1c2d3e4f50',
    budgetName: 'Total monthly',
    thresholdPct: 80,
    periodKey: '2026-12',
    message: 'Total monthly reached 80% of its limit',
    deliveredAt: '2026-12-25T10:00:00.000Z',
    createdAt: '2026-12-25T10:00:00.000Z',
  };

  it('parses a valid alert envelope and rejects bad fields', () => {
    expect(alertEventSchema.parse(ALERT)).toEqual(ALERT);
    expect(alertListResponseSchema.parse({ alerts: [ALERT] }).alerts).toHaveLength(1);
    expect(alertEventSchema.safeParse({ ...ALERT, thresholdPct: 0 }).success).toBe(false);
    expect(alertEventSchema.safeParse({ ...ALERT, thresholdPct: 101 }).success).toBe(false);
    expect(alertEventSchema.safeParse({ ...ALERT, id: 'not-a-uuid' }).success).toBe(false);
    expect(alertEventSchema.safeParse({ ...ALERT, budgetName: '' }).success).toBe(false);
    expect(alertEventSchema.safeParse({ ...ALERT, deliveredAt: 'nope' }).success).toBe(false);
    expect(alertEventSchema.safeParse({ ...ALERT, message: '' }).success).toBe(false);
  });

  it('alertListQuerySchema defaults limit to 50, coerces a numeric string, and bounds it', () => {
    expect(alertListQuerySchema.parse({})).toEqual({ limit: 50 });
    expect(alertListQuerySchema.parse({ limit: '25' })).toEqual({ limit: 25 });
    expect(alertListQuerySchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(alertListQuerySchema.safeParse({ limit: 201 }).success).toBe(false);
    expect(alertListQuerySchema.safeParse({ limit: 1.5 }).success).toBe(false);
    expect(alertListQuerySchema.safeParse({ limit: 'abc' }).success).toBe(false);
  });
});
