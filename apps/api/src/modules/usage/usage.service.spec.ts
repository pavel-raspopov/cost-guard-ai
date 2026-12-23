import { BadRequestException } from '@nestjs/common';
import {
  usageAggregatesResponseSchema,
  usageEntrySchema,
  usageListResponseSchema,
  type CreateUsageEntryInput,
  type UsageListQuery,
  type UsageRangeQuery,
} from '@costguard/shared';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import { usageTransactions, type UsageTransaction } from '../../db/schema.js';
import { UsageService } from './usage.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const USAGE_ID = '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f';
const SECOND_USAGE_ID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

const dialect = new PgDialect();
function toSql(where: unknown) {
  return dialect.sqlToQuery(where as SQL);
}

function makeRow(overrides: Partial<UsageTransaction> = {}): UsageTransaction {
  return {
    id: USAGE_ID,
    userId: USER_ID,
    connectionId: null,
    source: 'manual',
    provider: 'openai',
    model: 'gpt-4o',
    tokensPrompt: 100,
    tokensCompletion: 50,
    costUsd: '1.250000',
    occurredAt: new Date('2026-12-23T10:00:00.000Z'),
    note: null,
    dedupeHash: null,
    createdAt: new Date('2026-12-23T10:05:00.000Z'),
    ...overrides,
  };
}

function makeManualInput(
  overrides: Partial<CreateUsageEntryInput> = {},
): CreateUsageEntryInput {
  return {
    provider: 'openai',
    model: 'gpt-4o',
    costUsd: '1.25',
    source: 'manual',
    occurredAt: '2026-12-23',
    note: 'manual entry',
    ...overrides,
  };
}

function makeListQuery(overrides: Partial<UsageListQuery> = {}): UsageListQuery {
  return {
    from: '2026-12-01',
    to: '2026-12-31',
    limit: 50,
    offset: 0,
    ...overrides,
  };
}

interface OrderByOps {
  asc: (column: unknown) => unknown;
  desc: (column: unknown) => unknown;
}

interface FindManyArgs {
  where?: unknown;
  orderBy?: (table: typeof usageTransactions, ops: OrderByOps) => unknown[];
  limit?: number;
  offset?: number;
}

interface UserFindFirstArgs {
  where?: unknown;
  columns?: unknown;
}

interface HarnessOptions {
  user?: { timezone: string } | null;
  rows?: UsageTransaction[];
  total?: number;
  created?: UsageTransaction | null;
}

function makeHarness(opts: HarnessOptions = {}) {
  const defaultUser = opts.user === undefined ? { timezone: 'UTC' } : opts.user;
  const userFindFirst = vi.fn(async (_args: UserFindFirstArgs) => defaultUser);
  const findMany = vi.fn(async (_args: FindManyArgs) => opts.rows ?? []);
  const countWhere = vi.fn(async (_where: unknown) => [
    { total: opts.total ?? 0 },
  ]);
  const select = vi.fn((_fields: unknown) => ({
    from: vi.fn((_table: unknown) => ({
      where: countWhere,
    })),
  }));

  const inserted: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  let lastValues: Record<string, unknown> | null = null;
  const returning = vi.fn(async () => {
    if (opts.created === null) return [];
    if (opts.created) return [opts.created];
    return [makeRow(lastValues as Partial<UsageTransaction>)];
  });
  const insert = vi.fn((table: unknown) => ({
    values: vi.fn((values: Record<string, unknown>) => {
      inserted.push({ table, values });
      lastValues = values;
      return { returning };
    }),
  }));

  const db = {
    query: {
      users: { findFirst: userFindFirst },
      usageTransactions: { findMany },
    },
    select,
    insert,
  };

  const service = new UsageService(db as never);
  return {
    service,
    db,
    userFindFirst,
    findMany,
    select,
    countWhere,
    insert,
    inserted,
    returning,
  };
}

describe('UsageService.list', () => {
  it('maps encoded rows, applies pagination and returns the count total', async () => {
    const { service, findMany, userFindFirst, select, countWhere } = makeHarness({
      rows: [makeRow()],
      total: 3,
    });

    const result = await service.list(USER_ID, makeListQuery({ limit: 10, offset: 5 }));

    expect(result).toEqual({
      transactions: [
        {
          id: USAGE_ID,
          connectionId: null,
          provider: 'openai',
          model: 'gpt-4o',
          source: 'manual',
          tokensPrompt: 100,
          tokensCompletion: 50,
          costMicroUsd: 1_250_000,
          occurredAt: '2026-12-23T10:00:00.000Z',
          note: null,
          createdAt: '2026-12-23T10:05:00.000Z',
        },
      ],
      total: 3,
    });
    expect(usageListResponseSchema.parse(result)).toEqual(result);
    expect('dedupeHash' in result.transactions[0]!).toBe(false);

    expect(userFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ columns: { timezone: true } }),
    );
    const userArgs = userFindFirst.mock.calls[0]?.[0];
    expect(toSql(userArgs?.where).params).toEqual([USER_ID]);

    const args = findMany.mock.calls[0]?.[0];
    expect(args?.limit).toBe(10);
    expect(args?.offset).toBe(5);
    expect(toSql(args?.where)).toEqual({
      sql: '("usage_transactions"."user_id" = $1 and "usage_transactions"."occurred_at" >= $2 and "usage_transactions"."occurred_at" < $3)',
      params: [USER_ID, '2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'],
      typings: ['uuid', 'timestamp', 'timestamp'],
    });
    const order = args?.orderBy?.(usageTransactions, {
      desc: (column) => ({ dir: 'desc', column }),
      asc: (column) => ({ dir: 'asc', column }),
    });
    expect(order).toEqual([
      { dir: 'desc', column: usageTransactions.occurredAt },
      { dir: 'desc', column: usageTransactions.createdAt },
      { dir: 'desc', column: usageTransactions.id },
    ]);

    expect(select).toHaveBeenCalledWith({ total: expect.anything() });
    const fields = select.mock.calls[0]?.[0] as { total: SQL };
    expect(dialect.sqlToQuery(fields.total).sql).toBe('count(*)');
    expect(toSql(countWhere.mock.calls[0]?.[0])).toEqual(toSql(args?.where));
  });

  it('forwards provider, model and source filters to both the rows and count queries', async () => {
    const { service, findMany, countWhere } = makeHarness();

    await service.list(
      USER_ID,
      makeListQuery({
        provider: 'openai',
        model: 'gpt-4o',
        source: 'manual',
        limit: 25,
        offset: 10,
      }),
    );

    const args = findMany.mock.calls[0]?.[0];
    const query = toSql(args?.where);
    expect(query.params).toEqual([
      USER_ID,
      '2026-12-01T00:00:00.000Z',
      '2027-01-01T00:00:00.000Z',
      'openai',
      'gpt-4o',
      'manual',
    ]);
    expect(query.sql).toContain('"usage_transactions"."provider" = $4');
    expect(query.sql).toContain('"usage_transactions"."model" = $5');
    expect(query.sql).toContain('"usage_transactions"."source" = $6');
    expect(args?.limit).toBe(25);
    expect(args?.offset).toBe(10);
    expect(toSql(countWhere.mock.calls[0]?.[0]).params).toEqual(query.params);
  });

  it('rejects from > to with BadRequestException before querying rows', async () => {
    const { service, findMany, countWhere } = makeHarness();

    await expect(
      service.list(USER_ID, makeListQuery({ from: '2026-12-31', to: '2026-12-01' })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).not.toHaveBeenCalled();
    expect(countWhere).not.toHaveBeenCalled();
  });

  it('falls back to UTC when the user timezone is invalid', async () => {
    const { service, findMany } = makeHarness({
      user: { timezone: 'Not/AZone' },
    });

    await service.list(
      USER_ID,
      makeListQuery({ from: '2026-12-01', to: '2026-12-01' }),
    );

    expect(toSql(findMany.mock.calls[0]?.[0]?.where).params).toEqual([
      USER_ID,
      '2026-12-01T00:00:00.000Z',
      '2026-12-02T00:00:00.000Z',
    ]);
  });

  it('falls back to UTC when the user row is missing', async () => {
    const { service, findMany } = makeHarness({ user: null });

    await service.list(
      USER_ID,
      makeListQuery({ from: '2026-12-01', to: '2026-12-01' }),
    );

    expect(toSql(findMany.mock.calls[0]?.[0]?.where).params).toEqual([
      USER_ID,
      '2026-12-01T00:00:00.000Z',
      '2026-12-02T00:00:00.000Z',
    ]);
  });
});

describe('UsageService.aggregates', () => {
  it('aggregates all matching rows with exact µUSD sums and timezone day buckets', async () => {
    const rows = [
      makeRow({
        provider: 'openai',
        model: 'gpt-4o',
        tokensPrompt: 100,
        tokensCompletion: 50,
        costUsd: '1.250000',
        occurredAt: new Date('2026-12-23T20:00:00.000Z'),
      }),
      makeRow({
        id: SECOND_USAGE_ID,
        provider: 'openai',
        model: 'gpt-4o',
        tokensPrompt: 20,
        tokensCompletion: 10,
        costUsd: '0.500000',
        occurredAt: new Date('2026-12-23T23:30:00.000Z'),
      }),
      makeRow({
        id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        provider: 'openrouter',
        model: null,
        tokensPrompt: 0,
        tokensCompletion: 0,
        costUsd: '0.250000',
        occurredAt: new Date('2026-12-23T10:00:00.000Z'),
      }),
    ];
    const { service, findMany } = makeHarness({
      user: { timezone: 'Europe/Moscow' },
      rows,
    });

    const result = await service.aggregates(USER_ID, {
      from: '2026-12-23',
      to: '2026-12-24',
    });

    expect(result).toEqual({
      range: {
        from: '2026-12-23',
        to: '2026-12-24',
        timezone: 'Europe/Moscow',
      },
      totals: {
        costMicroUsd: 2_000_000,
        transactions: 3,
        tokensPrompt: 120,
        tokensCompletion: 60,
      },
      byDay: [
        { date: '2026-12-23', costMicroUsd: 1_500_000, transactions: 2 },
        { date: '2026-12-24', costMicroUsd: 500_000, transactions: 1 },
      ],
      byModel: [
        { model: 'gpt-4o', provider: 'openai', costMicroUsd: 1_750_000, transactions: 2 },
        { model: null, provider: 'openrouter', costMicroUsd: 250_000, transactions: 1 },
      ],
      byProvider: [
        { provider: 'openai', costMicroUsd: 1_750_000, transactions: 2 },
        { provider: 'openrouter', costMicroUsd: 250_000, transactions: 1 },
      ],
    });
    expect(usageAggregatesResponseSchema.parse(result)).toEqual(result);

    const args = findMany.mock.calls[0]?.[0];
    expect(toSql(args?.where)).toEqual({
      sql: '("usage_transactions"."user_id" = $1 and "usage_transactions"."occurred_at" >= $2 and "usage_transactions"."occurred_at" < $3)',
      params: [
        USER_ID,
        '2026-12-22T21:00:00.000Z',
        '2026-12-24T21:00:00.000Z',
      ],
      typings: ['uuid', 'timestamp', 'timestamp'],
    });
    expect(args?.limit).toBeUndefined();
    expect(args?.offset).toBeUndefined();
    const order = args?.orderBy?.(usageTransactions, {
      asc: (column) => ({ dir: 'asc', column }),
      desc: (column) => ({ dir: 'desc', column }),
    });
    expect(order).toEqual([
      { dir: 'asc', column: usageTransactions.occurredAt },
    ]);
  });

  it('returns zero totals and empty buckets for an empty range and forwards filters', async () => {
    const { service, findMany } = makeHarness({ rows: [] });
    const query: UsageRangeQuery = {
      from: '2026-12-23',
      to: '2026-12-23',
      provider: 'openai',
      model: 'gpt-4o',
      source: 'manual',
    };

    const result = await service.aggregates(USER_ID, query);

    expect(result).toEqual({
      range: { from: '2026-12-23', to: '2026-12-23', timezone: 'UTC' },
      totals: {
        costMicroUsd: 0,
        transactions: 0,
        tokensPrompt: 0,
        tokensCompletion: 0,
      },
      byDay: [],
      byModel: [],
      byProvider: [],
    });
    expect(usageAggregatesResponseSchema.parse(result)).toEqual(result);
    expect(toSql(findMany.mock.calls[0]?.[0]?.where).params).toEqual([
      USER_ID,
      '2026-12-23T00:00:00.000Z',
      '2026-12-24T00:00:00.000Z',
      'openai',
      'gpt-4o',
      'manual',
    ]);
  });

  it('rejects from > to with BadRequestException', async () => {
    const { service, findMany } = makeHarness();

    await expect(
      service.aggregates(USER_ID, { from: '2026-12-31', to: '2026-12-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe('UsageService.createManual', () => {
  it('inserts a manual entry with canonical 6dp cost and date anchored at noon UTC', async () => {
    const { service, inserted, userFindFirst } = makeHarness();

    const entry = await service.createManual(USER_ID, makeManualInput());

    expect(userFindFirst).not.toHaveBeenCalled();
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.table).toBe(usageTransactions);
    expect(inserted[0]?.values).toEqual({
      userId: USER_ID,
      connectionId: null,
      source: 'manual',
      provider: 'openai',
      model: 'gpt-4o',
      tokensPrompt: 0,
      tokensCompletion: 0,
      costUsd: '1.250000',
      occurredAt: new Date('2026-12-23T12:00:00.000Z'),
      note: 'manual entry',
      dedupeHash: null,
    });
    expect(entry).toEqual({
      id: USAGE_ID,
      connectionId: null,
      provider: 'openai',
      model: 'gpt-4o',
      source: 'manual',
      tokensPrompt: 0,
      tokensCompletion: 0,
      costMicroUsd: 1_250_000,
      occurredAt: '2026-12-23T12:00:00.000Z',
      note: 'manual entry',
      createdAt: '2026-12-23T10:05:00.000Z',
    });
    expect(usageEntrySchema.parse(entry)).toEqual(entry);
    expect('dedupeHash' in entry).toBe(false);
  });

  it('uses now when occurredAt is omitted and stores null model/note defaults', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-23T15:04:05.000Z'));
      const { service, inserted } = makeHarness();

      const entry = await service.createManual(USER_ID, {
        provider: 'anthropic',
        costUsd: '0.000001',
        source: 'manual',
      });

      const values = inserted[0]?.values;
      expect(values?.occurredAt).toEqual(new Date('2026-12-23T15:04:05.000Z'));
      expect(values?.model).toBeNull();
      expect(values?.note).toBeNull();
      expect(values?.costUsd).toBe('0.000001');
      expect(entry.costMicroUsd).toBe(1);
      expect(entry.occurredAt).toBe('2026-12-23T15:04:05.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects impossible occurredAt calendar dates without inserting', async () => {
    const { service, insert } = makeHarness();

    await expect(
      service.createManual(USER_ID, makeManualInput({ occurredAt: '2026-02-30' })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(insert).not.toHaveBeenCalled();
  });

  it('rejects non-manual sources with BadRequestException and does not insert', async () => {
    const { service, insert, inserted, userFindFirst } = makeHarness();

    await expect(
      service.createManual(USER_ID, makeManualInput({ source: 'api_sync' })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(insert).not.toHaveBeenCalled();
    expect(inserted).toHaveLength(0);
    expect(userFindFirst).not.toHaveBeenCalled();
  });

  it('throws when the insert returns no row', async () => {
    const { service } = makeHarness({ created: null });

    await expect(
      service.createManual(USER_ID, makeManualInput()),
    ).rejects.toThrow('Failed to create usage entry');
  });
});

describe('UsageService.exportCsv', () => {
  const HEADER_LINE =
    'occurred_at,provider,model,source,tokens_prompt,tokens_completion,cost_usd,note';

  it('exports ordered rows with RFC-4180 quoting, formula guard, 6dp cost and filename', async () => {
    const rows = [
      makeRow({
        costUsd: '1.25',
        note: '=SUM(A1), "quoted"',
      }),
      makeRow({
        id: SECOND_USAGE_ID,
        provider: 'openrouter',
        model: null,
        source: 'api_sync',
        tokensPrompt: 0,
        tokensCompletion: 0,
        costUsd: '0.000001',
        occurredAt: new Date('2026-12-22T10:00:00.000Z'),
        note: null,
      }),
    ];
    const { service, findMany } = makeHarness({ rows });

    const result = await service.exportCsv(USER_ID, {
      from: '2026-12-01',
      to: '2026-12-31',
    });

    expect(result.filename).toBe('costguard-usage-2026-12-01-to-2026-12-31.csv');
    expect(result.csv).toBe(
      `${HEADER_LINE}\r\n` +
        '2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,"\'=SUM(A1), ""quoted"""\r\n' +
        '2026-12-22T10:00:00.000Z,openrouter,,api_sync,0,0,0.000001,\r\n',
    );

    const args = findMany.mock.calls[0]?.[0];
    expect(toSql(args?.where).params).toEqual([
      USER_ID,
      '2026-12-01T00:00:00.000Z',
      '2027-01-01T00:00:00.000Z',
    ]);
    expect(args?.limit).toBeUndefined();
    expect(args?.offset).toBeUndefined();
    const order = args?.orderBy?.(usageTransactions, {
      asc: (column) => ({ dir: 'asc', column }),
      desc: (column) => ({ dir: 'desc', column }),
    });
    expect(order).toEqual([
      { dir: 'asc', column: usageTransactions.occurredAt },
      { dir: 'asc', column: usageTransactions.createdAt },
      { dir: 'asc', column: usageTransactions.id },
    ]);
  });

  it('forwards filters and rejects an invalid range', async () => {
    const { service, findMany } = makeHarness({ rows: [] });

    const result = await service.exportCsv(USER_ID, {
      from: '2026-12-01',
      to: '2026-12-01',
      provider: 'openai',
      model: 'gpt-4o',
      source: 'manual',
    });

    expect(result.csv).toBe(`${HEADER_LINE}\r\n`);
    expect(toSql(findMany.mock.calls[0]?.[0]?.where).params).toEqual([
      USER_ID,
      '2026-12-01T00:00:00.000Z',
      '2026-12-02T00:00:00.000Z',
      'openai',
      'gpt-4o',
      'manual',
    ]);

    await expect(
      service.exportCsv(USER_ID, { from: '2026-12-31', to: '2026-12-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).toHaveBeenCalledTimes(1);
  });
});
