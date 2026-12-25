import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  budgetListResponseSchema,
  budgetSchema,
  budgetStatusListResponseSchema,
  createBudgetSchema,
  updateBudgetSchema,
  type CreateBudgetInput,
  type UpdateBudgetInput,
} from '@costguard/shared';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import {
  budgets,
  type Budget as BudgetRow,
  type Subscription as SubscriptionRow,
  type UsageTransaction,
} from '../../db/schema.js';
import { BudgetsService } from './budgets.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const BUDGET_ID = '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f';
const SECOND_BUDGET_ID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const THIRD_BUDGET_ID = '8b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e';
const FOURTH_BUDGET_ID = '9c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e6f';
const CREATED_AT = new Date('2026-12-25T10:00:00.000Z');
const UPDATED_AT = new Date('2026-12-25T11:00:00.000Z');

const dialect = new PgDialect();
function toSql(where: unknown) {
  return dialect.sqlToQuery(where as SQL);
}

function makeRow(overrides: Partial<BudgetRow> = {}): BudgetRow {
  return {
    id: BUDGET_ID,
    userId: USER_ID,
    name: 'Total monthly',
    scope: 'total',
    scopeRef: null,
    period: 'monthly',
    limitMicroUsd: 100_000_000,
    thresholds: [50, 80, 100],
    isActive: true,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

function makeCreateInput(
  overrides: Record<string, unknown> = {},
): CreateBudgetInput {
  return createBudgetSchema.parse({
    name: 'Total monthly',
    scope: 'total',
    period: 'monthly',
    limitUsd: '100.00',
    ...overrides,
  });
}

type UsageRow = Pick<UsageTransaction, 'provider' | 'costUsd' | 'occurredAt'>;
type SubscriptionSpendRow = Pick<
  SubscriptionRow,
  'category' | 'priceMicroUsd' | 'billingCycle' | 'isActive'
>;

interface OrderByOps {
  asc: (column: unknown) => unknown;
  desc: (column: unknown) => unknown;
}

interface FindManyArgs {
  where?: unknown;
  orderBy?: (table: typeof budgets, ops: OrderByOps) => unknown[];
  columns?: Record<string, boolean>;
}

interface FindFirstArgs {
  where?: unknown;
  columns?: Record<string, boolean>;
}

interface HarnessOptions {
  rows?: BudgetRow[];
  found?: BudgetRow | null;
  created?: BudgetRow | null;
  updated?: BudgetRow | null;
  deleted?: { id: string } | null;
  user?: { timezone: string } | null;
  subscriptions?: SubscriptionSpendRow[];
  usage?: UsageRow[];
}

function makeHarness(opts: HarnessOptions = {}) {
  const budgetFindMany = vi.fn(async (_args: FindManyArgs) => opts.rows ?? []);
  const budgetFindFirst = vi.fn(async (_args: FindFirstArgs) => {
    if (opts.found !== undefined) return opts.found;
    return makeRow();
  });
  const userFindFirst = vi.fn(async (_args: FindFirstArgs) => {
    if (opts.user !== undefined) return opts.user;
    return { timezone: 'UTC' };
  });
  const subscriptionFindMany = vi.fn(
    async (_args: FindManyArgs) => opts.subscriptions ?? [],
  );
  const usageFindMany = vi.fn(async (_args: FindManyArgs) => opts.usage ?? []);

  const inserted: Array<{ table: unknown; values: Record<string, unknown> }> =
    [];
  const updateWhere: unknown[] = [];
  const updates: Array<{ table: unknown; patch: Record<string, unknown> }> = [];
  const deletes: Array<{ table: unknown; where: unknown }> = [];
  const deleteWhere: unknown[] = [];

  const insert = vi.fn((table: unknown) => ({
    values: vi.fn((values: Record<string, unknown>) => {
      inserted.push({ table, values });
      return {
        returning: vi.fn(async () => {
          if (opts.created === null) return [];
          if (opts.created) return [opts.created];
          return [makeRow(values as Partial<BudgetRow>)];
        }),
      };
    }),
  }));

  const update = vi.fn((table: unknown) => ({
    set: vi.fn((patch: Record<string, unknown>) => {
      updates.push({ table, patch });
      return {
        where: vi.fn((where: unknown) => {
          updateWhere.push(where);
          return {
            returning: vi.fn(async () => {
              if (opts.updated === null) return [];
              if (opts.updated) return [opts.updated];
              return [makeRow(patch as Partial<BudgetRow>)];
            }),
          };
        }),
      };
    }),
  }));

  const deleteFn = vi.fn((table: unknown) => ({
    where: vi.fn((where: unknown) => {
      deletes.push({ table, where });
      deleteWhere.push(where);
      return {
        returning: vi.fn(async () => {
          if (opts.deleted === null) return [];
          if (opts.deleted) return [opts.deleted];
          return [{ id: BUDGET_ID }];
        }),
      };
    }),
  }));

  const db = {
    query: {
      budgets: { findMany: budgetFindMany, findFirst: budgetFindFirst },
      users: { findFirst: userFindFirst },
      subscriptions: { findMany: subscriptionFindMany },
      usageTransactions: { findMany: usageFindMany },
    },
    insert,
    update,
    delete: deleteFn,
  };

  const service = new BudgetsService(db as never);
  return {
    service,
    db,
    budgetFindMany,
    budgetFindFirst,
    userFindFirst,
    subscriptionFindMany,
    usageFindMany,
    insert,
    inserted,
    update,
    updates,
    updateWhere,
    deleteFn,
    deletes,
    deleteWhere,
  };
}

describe('BudgetsService.list', () => {
  it('queries by userId, orders active first and maps DB rows to Budget DTOs', async () => {
    const { service, budgetFindMany } = makeHarness({
      rows: [
        makeRow({ thresholds: [100, 50, 80] }),
        makeRow({
          id: SECOND_BUDGET_ID,
          name: 'AI tools monthly',
          scope: 'category',
          scopeRef: 'ai_tool',
          period: 'weekly',
          limitMicroUsd: 30_000_000,
          thresholds: [75],
          isActive: false,
          createdAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
        }),
      ],
    });

    const result = await service.list(USER_ID);

    expect(result).toEqual([
      {
        id: BUDGET_ID,
        name: 'Total monthly',
        scope: 'total',
        scopeRef: null,
        period: 'monthly',
        limitMicroUsd: 100_000_000,
        thresholds: [50, 80, 100],
        isActive: true,
        createdAt: '2026-12-25T10:00:00.000Z',
        updatedAt: '2026-12-25T10:00:00.000Z',
      },
      {
        id: SECOND_BUDGET_ID,
        name: 'AI tools monthly',
        scope: 'category',
        scopeRef: 'ai_tool',
        period: 'weekly',
        limitMicroUsd: 30_000_000,
        thresholds: [75],
        isActive: false,
        createdAt: '2026-12-25T11:00:00.000Z',
        updatedAt: '2026-12-25T11:00:00.000Z',
      },
    ]);
    expect(budgetListResponseSchema.parse({ budgets: result })).toEqual({
      budgets: result,
    });

    const args = budgetFindMany.mock.calls[0]?.[0];
    const whereQuery = toSql(args?.where);
    expect(whereQuery.sql).toBe('"budgets"."user_id" = $1');
    expect(whereQuery.params).toEqual([USER_ID]);
    const order = args?.orderBy?.(budgets, {
      desc: (column) => ({ dir: 'desc', column }),
      asc: (column) => ({ dir: 'asc', column }),
    });
    expect(order).toEqual([
      { dir: 'desc', column: budgets.isActive },
      { dir: 'asc', column: budgets.createdAt },
      { dir: 'asc', column: budgets.id },
    ]);
  });

  it('returns an empty list when the user has no budgets', async () => {
    const { service } = makeHarness({ rows: [] });

    await expect(service.list(USER_ID)).resolves.toEqual([]);
  });
});

describe('BudgetsService.get', () => {
  it('filters by both id and userId and maps the found row', async () => {
    const { service, budgetFindFirst } = makeHarness({
      found: makeRow({
        scope: 'provider',
        scopeRef: 'openrouter',
        period: 'weekly',
        thresholds: [80, 50],
      }),
    });

    const result = await service.get(USER_ID, BUDGET_ID);

    expect(result).toEqual({
      id: BUDGET_ID,
      name: 'Total monthly',
      scope: 'provider',
      scopeRef: 'openrouter',
      period: 'weekly',
      limitMicroUsd: 100_000_000,
      thresholds: [50, 80],
      isActive: true,
      createdAt: '2026-12-25T10:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
    });
    expect(budgetSchema.parse(result)).toEqual(result);
    expect(toSql(budgetFindFirst.mock.calls[0]?.[0]?.where)).toEqual({
      sql: '("budgets"."id" = $1 and "budgets"."user_id" = $2)',
      params: [BUDGET_ID, USER_ID],
      typings: ['uuid', 'uuid'],
    });
  });

  it('throws NotFoundException for a missing or foreign budget', async () => {
    const { service } = makeHarness({ found: null });

    await expect(service.get(USER_ID, BUDGET_ID)).rejects.toThrow(
      new NotFoundException('Budget not found'),
    );
  });
});

describe('BudgetsService.create', () => {
  it('stores a total budget with null scopeRef, µUSD limit, sorted thresholds and mapped DTO', async () => {
    const { service, insert, inserted } = makeHarness({
      created: makeRow({ thresholds: [50, 80] }),
    });

    const input = makeCreateInput({ thresholds: [80, 50] });
    expect(input.thresholds).toEqual([50, 80]);
    const result = await service.create(USER_ID, input);

    expect(insert).toHaveBeenCalledTimes(1);
    expect(inserted[0]?.table).toBe(budgets);
    expect(inserted[0]?.values).toEqual({
      userId: USER_ID,
      name: 'Total monthly',
      scope: 'total',
      scopeRef: null,
      period: 'monthly',
      limitMicroUsd: 100_000_000,
      thresholds: [50, 80],
      isActive: true,
    });
    expect(result).toEqual({
      id: BUDGET_ID,
      name: 'Total monthly',
      scope: 'total',
      scopeRef: null,
      period: 'monthly',
      limitMicroUsd: 100_000_000,
      thresholds: [50, 80],
      isActive: true,
      createdAt: '2026-12-25T10:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
    });
    expect(budgetSchema.parse(result)).toEqual(result);
  });

  it('trims schema values, stores provider scopeRef, defaults and converts price', async () => {
    const { service, inserted } = makeHarness({
      created: makeRow({
        name: 'OpenRouter weekly',
        scope: 'provider',
        scopeRef: 'openrouter',
        period: 'weekly',
        limitMicroUsd: 10_000_000,
        thresholds: [50, 80],
        isActive: false,
      }),
    });

    const input = makeCreateInput({
      name: '  OpenRouter weekly  ',
      scope: 'provider',
      scopeRef: '  openrouter  ',
      period: 'weekly',
      limitUsd: '10.00',
      thresholds: [80, 50],
      isActive: false,
    });
    const result = await service.create(USER_ID, input);

    expect(inserted[0]?.values).toEqual({
      userId: USER_ID,
      name: 'OpenRouter weekly',
      scope: 'provider',
      scopeRef: 'openrouter',
      period: 'weekly',
      limitMicroUsd: 10_000_000,
      thresholds: [50, 80],
      isActive: false,
    });
    expect(result.scope).toBe('provider');
    expect(result.scopeRef).toBe('openrouter');
    expect(result.limitMicroUsd).toBe(10_000_000);
  });

  it('defaults thresholds and isActive and forces scopeRef null for total even if passed', async () => {
    const defaults = makeCreateInput();
    expect(defaults.thresholds).toEqual([50, 80, 100]);
    expect(defaults.isActive).toBe(true);

    const { service, inserted } = makeHarness({
      created: makeRow({ thresholds: [50, 80, 100] }),
    });
    const input = {
      ...defaults,
      scopeRef: 'openrouter',
    } as CreateBudgetInput;
    await service.create(USER_ID, input);

    expect(inserted[0]?.values?.scopeRef).toBeNull();
    expect(inserted[0]?.values?.thresholds).toEqual([50, 80, 100]);
    expect(inserted[0]?.values?.isActive).toBe(true);
  });

  it('sorts unsorted thresholds defensively at the service boundary', async () => {
    const { service, inserted } = makeHarness({
      created: makeRow({ thresholds: [50, 80] }),
    });
    const input = {
      ...makeCreateInput(),
      thresholds: [80, 50],
    } as CreateBudgetInput;
    await service.create(USER_ID, input);

    expect(inserted[0]?.values?.thresholds).toEqual([50, 80]);
  });

  it('throws when the insert returns no row', async () => {
    const { service } = makeHarness({ created: null });

    await expect(service.create(USER_ID, makeCreateInput())).rejects.toThrow(
      'Failed to create budget',
    );
  });
});

describe('BudgetsService.update', () => {
  it('applies only provided keys plus updatedAt', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-25T12:00:00.000Z'));
      const { service, update, updates, updateWhere, budgetFindFirst } =
        makeHarness({
          found: makeRow(),
          updated: makeRow({
            name: 'Renamed',
            updatedAt: new Date('2026-12-25T12:00:00.000Z'),
          }),
        });

      const input = updateBudgetSchema.parse({ name: '  Renamed  ' });
      expect(input).toEqual({ name: 'Renamed' });
      const result = await service.update(USER_ID, BUDGET_ID, input);

      expect(toSql(budgetFindFirst.mock.calls[0]?.[0]?.where)).toEqual({
        sql: '("budgets"."id" = $1 and "budgets"."user_id" = $2)',
        params: [BUDGET_ID, USER_ID],
        typings: ['uuid', 'uuid'],
      });
      expect(update).toHaveBeenCalledTimes(1);
      const patch = updates[0]?.patch;
      expect(Object.keys(patch ?? {}).sort()).toEqual(['name', 'updatedAt']);
      expect(patch?.name).toBe('Renamed');
      expect(patch?.updatedAt).toEqual(new Date('2026-12-25T12:00:00.000Z'));
      expect(patch).not.toHaveProperty('scope');
      expect(patch).not.toHaveProperty('scopeRef');
      expect(patch).not.toHaveProperty('limitMicroUsd');
      expect(toSql(updateWhere[0])).toEqual({
        sql: '("budgets"."id" = $1 and "budgets"."user_id" = $2)',
        params: [BUDGET_ID, USER_ID],
        typings: ['uuid', 'uuid'],
      });
      expect(result.name).toBe('Renamed');
      expect(result.updatedAt).toBe('2026-12-25T12:00:00.000Z');
      expect(budgetSchema.parse(result)).toEqual(result);
    } finally {
      vi.useRealTimers();
    }
  });

  it('converts limitUsd and sorts thresholds while only patching provided keys', async () => {
    const { service, updates } = makeHarness({
      found: makeRow(),
      updated: makeRow({
        limitMicroUsd: 250_500_000,
        thresholds: [50, 80],
        updatedAt: UPDATED_AT,
      }),
    });

    const result = await service.update(
      USER_ID,
      BUDGET_ID,
      updateBudgetSchema.parse({ limitUsd: '250.50', thresholds: [80, 50] }),
    );

    const patch = updates[0]?.patch;
    expect(Object.keys(patch ?? {}).sort()).toEqual([
      'limitMicroUsd',
      'thresholds',
      'updatedAt',
    ]);
    expect(patch?.limitMicroUsd).toBe(250_500_000);
    expect(patch?.thresholds).toEqual([50, 80]);
    expect(patch?.updatedAt).toBeInstanceOf(Date);
    expect(result.limitMicroUsd).toBe(250_500_000);
    expect(result.thresholds).toEqual([50, 80]);
  });

  it('rejects invalid merged scope/scopeRef combinations without updating', async () => {
    const cases: Array<{
      existing: Partial<BudgetRow>;
      input: UpdateBudgetInput;
      message: string;
    }> = [
      {
        existing: { scope: 'total', scopeRef: null },
        input: { scope: 'provider' },
        message: 'scopeRef is required for a provider budget',
      },
      {
        existing: { scope: 'total', scopeRef: null },
        input: { scope: 'category' },
        message: 'scopeRef is required for a category budget',
      },
      {
        existing: { scope: 'category', scopeRef: 'ai_tool' },
        input: { scope: 'category', scopeRef: 'openrouter' },
        message: 'scopeRef must be a supported category',
      },
      {
        existing: { scope: 'provider', scopeRef: 'openrouter' },
        input: { scope: 'category' },
        message: 'scopeRef must be a supported category',
      },
      {
        existing: { scope: 'provider', scopeRef: 'openrouter' },
        input: { scopeRef: 'nope' },
        message: 'scopeRef must be a supported provider',
      },
      {
        existing: { scope: 'total', scopeRef: null },
        input: { scopeRef: 'openrouter' },
        message: 'scopeRef must be null for a total budget',
      },
      {
        existing: { scope: 'total', scopeRef: null },
        input: { scope: 'total', scopeRef: 'openrouter' },
        message: 'scopeRef must be null for a total budget',
      },
      {
        existing: { scope: 'provider', scopeRef: 'openrouter' },
        input: { scopeRef: null },
        message: 'scopeRef is required for a provider budget',
      },
    ];

    for (const testCase of cases) {
      const { service, update } = makeHarness({
        found: makeRow(testCase.existing),
      });
      await expect(
        service.update(USER_ID, BUDGET_ID, testCase.input),
      ).rejects.toThrow(new BadRequestException(testCase.message));
      expect(update).not.toHaveBeenCalled();
    }
  });

  it('accepts a valid provider scope change and updates scope and scopeRef', async () => {
    const { service, updates } = makeHarness({
      found: makeRow({ scope: 'total', scopeRef: null }),
      updated: makeRow({
        scope: 'provider',
        scopeRef: 'openai',
        updatedAt: UPDATED_AT,
      }),
    });

    const result = await service.update(
      USER_ID,
      BUDGET_ID,
      updateBudgetSchema.parse({ scope: 'provider', scopeRef: 'openai' }),
    );

    const patch = updates[0]?.patch;
    expect(Object.keys(patch ?? {}).sort()).toEqual([
      'scope',
      'scopeRef',
      'updatedAt',
    ]);
    expect(patch?.scope).toBe('provider');
    expect(patch?.scopeRef).toBe('openai');
    expect(result.scope).toBe('provider');
    expect(result.scopeRef).toBe('openai');
  });

  it('allows changing scopeRef on an existing provider budget', async () => {
    const { service, updates } = makeHarness({
      found: makeRow({ scope: 'provider', scopeRef: 'openrouter' }),
      updated: makeRow({
        scope: 'provider',
        scopeRef: 'openai',
        updatedAt: UPDATED_AT,
      }),
    });

    const result = await service.update(USER_ID, BUDGET_ID, {
      scopeRef: 'openai',
    });

    const patch = updates[0]?.patch;
    expect(Object.keys(patch ?? {}).sort()).toEqual(['scopeRef', 'updatedAt']);
    expect(patch?.scopeRef).toBe('openai');
    expect(result.scopeRef).toBe('openai');
  });

  it('clears old scopeRef when changing scope to total', async () => {
    for (const input of [
      { scope: 'total' } as UpdateBudgetInput,
      updateBudgetSchema.parse({ scope: 'total', scopeRef: null }),
    ]) {
      const { service, updates } = makeHarness({
        found: makeRow({ scope: 'provider', scopeRef: 'openrouter' }),
        updated: makeRow({
          scope: 'total',
          scopeRef: null,
          updatedAt: UPDATED_AT,
        }),
      });

      const result = await service.update(USER_ID, BUDGET_ID, input);

      const patch = updates[0]?.patch;
      expect(Object.keys(patch ?? {}).sort()).toEqual([
        'scope',
        'scopeRef',
        'updatedAt',
      ]);
      expect(patch?.scope).toBe('total');
      expect(patch?.scopeRef).toBeNull();
      expect(result.scope).toBe('total');
      expect(result.scopeRef).toBeNull();
    }
  });

  it('rejects empty patches at the schema boundary', () => {
    expect(updateBudgetSchema.safeParse({}).success).toBe(false);
  });

  it('throws NotFoundException when the budget is missing or foreign before updating', async () => {
    const { service, update, budgetFindFirst } = makeHarness({ found: null });

    await expect(
      service.update(USER_ID, BUDGET_ID, { name: 'Renamed' }),
    ).rejects.toThrow(new NotFoundException('Budget not found'));
    expect(budgetFindFirst).toHaveBeenCalledTimes(1);
    expect(toSql(budgetFindFirst.mock.calls[0]?.[0]?.where).params).toEqual([
      BUDGET_ID,
      USER_ID,
    ]);
    expect(update).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when update returns no row', async () => {
    const { service, updateWhere } = makeHarness({
      found: makeRow(),
      updated: null,
    });

    await expect(
      service.update(USER_ID, BUDGET_ID, { isActive: false }),
    ).rejects.toThrow(new NotFoundException('Budget not found'));
    expect(toSql(updateWhere[0]).params).toEqual([BUDGET_ID, USER_ID]);
  });
});

describe('BudgetsService.remove', () => {
  it('deletes by both id and userId and resolves on deleted row', async () => {
    const { service, deleteFn, deletes } = makeHarness({
      deleted: { id: BUDGET_ID },
    });

    await expect(service.remove(USER_ID, BUDGET_ID)).resolves.toBeUndefined();

    expect(deleteFn).toHaveBeenCalledTimes(1);
    expect(deletes[0]?.table).toBe(budgets);
    expect(toSql(deletes[0]?.where)).toEqual({
      sql: '("budgets"."id" = $1 and "budgets"."user_id" = $2)',
      params: [BUDGET_ID, USER_ID],
      typings: ['uuid', 'uuid'],
    });
  });

  it('throws NotFoundException when delete returns no row', async () => {
    const { service } = makeHarness({ deleted: null });

    await expect(service.remove(USER_ID, BUDGET_ID)).rejects.toThrow(
      new NotFoundException('Budget not found'),
    );
  });
});

describe('BudgetsService.status', () => {
  const NOW = new Date('2026-12-25T10:00:00.000Z');

  it('returns empty status with timezone and generatedAt without querying subscriptions or usage', async () => {
    const {
      service,
      budgetFindMany,
      userFindFirst,
      subscriptionFindMany,
      usageFindMany,
    } = makeHarness({ rows: [], user: { timezone: 'Asia/Tokyo' } });

    const result = await service.status(USER_ID, NOW);

    expect(result).toEqual({
      timezone: 'Asia/Tokyo',
      generatedAt: NOW.toISOString(),
      budgets: [],
    });
    expect(budgetStatusListResponseSchema.parse(result)).toEqual(result);

    expect(userFindFirst).toHaveBeenCalledTimes(1);
    const userArgs = userFindFirst.mock.calls[0]?.[0];
    expect(toSql(userArgs?.where)).toEqual({
      sql: '"users"."id" = $1',
      params: [USER_ID],
      typings: ['uuid'],
    });
    expect(userArgs?.columns).toEqual({ timezone: true });

    const budgetArgs = budgetFindMany.mock.calls[0]?.[0];
    expect(toSql(budgetArgs?.where)).toEqual({
      sql: '"budgets"."user_id" = $1',
      params: [USER_ID],
      typings: ['uuid'],
    });
    const order = budgetArgs?.orderBy?.(budgets, {
      desc: (column) => ({ dir: 'desc', column }),
      asc: (column) => ({ dir: 'asc', column }),
    });
    expect(order).toEqual([
      { dir: 'desc', column: budgets.isActive },
      { dir: 'asc', column: budgets.createdAt },
      { dir: 'asc', column: budgets.id },
    ]);
    expect(subscriptionFindMany).not.toHaveBeenCalled();
    expect(usageFindMany).not.toHaveBeenCalled();
  });

  it('falls back to UTC when the user is missing or has an invalid timezone', async () => {
    const now = new Date('2026-12-31T23:30:00.000Z');
    for (const user of [null, { timezone: 'Not/AZone' }]) {
      const { service } = makeHarness({ user, rows: [makeRow()] });

      const result = await service.status(USER_ID, now);

      expect(result.timezone).toBe('UTC');
      expect(result.generatedAt).toBe(now.toISOString());
      expect(result.budgets[0]?.periodKey).toBe('2026-12');
      expect(result.budgets[0]?.periodStart).toBe('2026-12-01');
      expect(result.budgets[0]?.periodEnd).toBe('2026-12-31');
    }
  });

  it('uses the user timezone for period keys and bounds the usage query across all budgets', async () => {
    const now = new Date('2026-12-31T23:30:00.000Z');
    const { service, usageFindMany } = makeHarness({
      user: { timezone: 'Pacific/Auckland' },
      rows: [
        makeRow({ id: BUDGET_ID, name: 'Monthly', period: 'monthly' }),
        makeRow({
          id: SECOND_BUDGET_ID,
          name: 'Weekly',
          period: 'weekly',
          isActive: false,
        }),
      ],
    });

    const result = await service.status(USER_ID, now);

    expect(result.timezone).toBe('Pacific/Auckland');
    expect(result.generatedAt).toBe(now.toISOString());
    expect(result.budgets.map((item) => item.budget.name)).toEqual([
      'Monthly',
      'Weekly',
    ]);
    const monthly = result.budgets[0];
    const weekly = result.budgets[1];
    expect(monthly?.periodKey).toBe('2027-01');
    expect(monthly?.periodStart).toBe('2027-01-01');
    expect(monthly?.periodEnd).toBe('2027-01-31');
    expect(weekly?.periodKey).toBe('2026-W53');
    expect(weekly?.periodStart).toBe('2026-12-28');
    expect(weekly?.periodEnd).toBe('2027-01-03');
    expect(weekly?.budget.isActive).toBe(false);
    expect(budgetStatusListResponseSchema.parse(result)).toEqual(result);

    const usageArgs = usageFindMany.mock.calls[0]?.[0];
    expect(toSql(usageArgs?.where)).toEqual({
      sql: '("usage_transactions"."user_id" = $1 and "usage_transactions"."occurred_at" >= $2 and "usage_transactions"."occurred_at" < $3)',
      params: [USER_ID, '2026-12-27T11:00:00.000Z', '2027-01-31T11:00:00.000Z'],
      typings: ['uuid', 'timestamp', 'timestamp'],
    });
  });

  it('computes exact spend per scope/period, includes inactive budgets and ignores inactive subscriptions', async () => {
    const { service, subscriptionFindMany, usageFindMany } = makeHarness({
      user: { timezone: 'UTC' },
      rows: [
        makeRow({
          id: BUDGET_ID,
          name: 'Total monthly',
          scope: 'total',
          scopeRef: null,
          period: 'monthly',
          limitMicroUsd: 50_000_000,
          thresholds: [50, 80, 100],
          isActive: true,
        }),
        makeRow({
          id: SECOND_BUDGET_ID,
          name: 'OpenRouter weekly',
          scope: 'provider',
          scopeRef: 'openrouter',
          period: 'weekly',
          limitMicroUsd: 10_000_000,
          thresholds: [50, 80, 100],
          isActive: true,
          createdAt: UPDATED_AT,
        }),
        makeRow({
          id: THIRD_BUDGET_ID,
          name: 'AI tools monthly',
          scope: 'category',
          scopeRef: 'ai_tool',
          period: 'monthly',
          limitMicroUsd: 20_000_000,
          thresholds: [50, 80, 100],
          isActive: true,
          createdAt: UPDATED_AT,
        }),
        makeRow({
          id: FOURTH_BUDGET_ID,
          name: 'Inactive weekly',
          scope: 'total',
          scopeRef: null,
          period: 'weekly',
          limitMicroUsd: 5_000_000,
          thresholds: [50, 80, 100],
          isActive: false,
          createdAt: UPDATED_AT,
        }),
      ],
      usage: [
        {
          provider: 'openrouter',
          costUsd: '5.000000',
          occurredAt: new Date('2026-12-25T09:00:00.000Z'),
        },
        {
          provider: 'openai',
          costUsd: '2.000000',
          occurredAt: new Date('2026-12-24T09:00:00.000Z'),
        },
        {
          provider: 'openai',
          costUsd: '1.000000',
          occurredAt: new Date('2026-12-10T09:00:00.000Z'),
        },
      ],
      subscriptions: [
        {
          category: 'ai_tool',
          priceMicroUsd: 20_000_000,
          billingCycle: 'monthly',
          isActive: true,
        },
        {
          category: 'saas',
          priceMicroUsd: 120_000_000,
          billingCycle: 'yearly',
          isActive: true,
        },
        {
          category: 'ai_tool',
          priceMicroUsd: 99_000_000,
          billingCycle: 'monthly',
          isActive: false,
        },
      ],
    });

    const result = await service.status(USER_ID, NOW);

    expect(result.timezone).toBe('UTC');
    expect(result.generatedAt).toBe('2026-12-25T10:00:00.000Z');
    expect(result.budgets.map((item) => item.budget.name)).toEqual([
      'Total monthly',
      'OpenRouter weekly',
      'AI tools monthly',
      'Inactive weekly',
    ]);
    expect(budgetStatusListResponseSchema.parse(result)).toEqual(result);

    const [totalMonthly, openRouterWeekly, aiToolsMonthly, inactiveWeekly] =
      result.budgets;

    expect(totalMonthly).toMatchObject({
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      spentMicroUsd: 38_000_000,
      remainingMicroUsd: 12_000_000,
      pctUsed: 76,
      thresholdsCrossed: [50],
      nextThresholdPct: 80,
      status: 'warning',
    });
    expect(openRouterWeekly).toMatchObject({
      periodKey: '2026-W52',
      periodStart: '2026-12-21',
      periodEnd: '2026-12-27',
      spentMicroUsd: 5_000_000,
      remainingMicroUsd: 5_000_000,
      pctUsed: 50,
      thresholdsCrossed: [50],
      nextThresholdPct: 80,
      status: 'warning',
    });
    expect(aiToolsMonthly).toMatchObject({
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      spentMicroUsd: 20_000_000,
      remainingMicroUsd: 0,
      pctUsed: 100,
      thresholdsCrossed: [50, 80, 100],
      nextThresholdPct: null,
      status: 'over',
    });
    expect(inactiveWeekly?.budget.isActive).toBe(false);
    expect(inactiveWeekly).toMatchObject({
      periodKey: '2026-W52',
      periodStart: '2026-12-21',
      periodEnd: '2026-12-27',
      spentMicroUsd: 13_923_077,
      remainingMicroUsd: -8_923_077,
      pctUsed: 278.46,
      thresholdsCrossed: [50, 80, 100],
      nextThresholdPct: null,
      status: 'over',
    });

    const subscriptionArgs = subscriptionFindMany.mock.calls[0]?.[0];
    expect(toSql(subscriptionArgs?.where)).toEqual({
      sql: '("subscriptions"."user_id" = $1 and "subscriptions"."is_active" = $2)',
      params: [USER_ID, true],
      typings: ['uuid', 'none'],
    });
    expect(subscriptionArgs?.columns).toEqual({
      category: true,
      priceMicroUsd: true,
      billingCycle: true,
      isActive: true,
    });

    const usageArgs = usageFindMany.mock.calls[0]?.[0];
    expect(toSql(usageArgs?.where)).toEqual({
      sql: '("usage_transactions"."user_id" = $1 and "usage_transactions"."occurred_at" >= $2 and "usage_transactions"."occurred_at" < $3)',
      params: [USER_ID, '2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'],
      typings: ['uuid', 'timestamp', 'timestamp'],
    });
    expect(usageArgs?.columns).toEqual({
      provider: true,
      costUsd: true,
      occurredAt: true,
    });
  });
});
