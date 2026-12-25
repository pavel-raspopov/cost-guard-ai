import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  createSubscriptionSchema,
  subscriptionListResponseSchema,
  subscriptionRollupResponseSchema,
  subscriptionSchema,
  type CreateSubscriptionInput,
  type UpdateSubscriptionInput,
} from '@costguard/shared';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import {
  subscriptions,
  type Subscription as SubscriptionRow,
} from '../../db/schema.js';
import { SubscriptionsService } from './subscriptions.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const SUB_ID = '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f';
const SECOND_SUB_ID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const CREATED_AT = new Date('2026-12-25T10:00:00.000Z');
const UPDATED_AT = new Date('2026-12-25T11:00:00.000Z');

const dialect = new PgDialect();
function toSql(where: unknown) {
  return dialect.sqlToQuery(where as SQL);
}

function makeRow(overrides: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    id: SUB_ID,
    userId: USER_ID,
    name: 'Cursor Pro',
    vendor: 'Anysphere',
    category: 'ai_tool',
    priceMicroUsd: 20_000_000,
    currency: 'usd',
    billingCycle: 'monthly',
    nextRenewalAt: null,
    isActive: true,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

function makeCreateInput(
  overrides: Record<string, unknown> = {},
): CreateSubscriptionInput {
  return createSubscriptionSchema.parse({
    name: 'Cursor Pro',
    vendor: '  Anysphere  ',
    category: 'ai_tool',
    priceUsd: '20.00',
    billingCycle: 'monthly',
    ...overrides,
  });
}

interface OrderByOps {
  asc: (column: unknown) => unknown;
  desc: (column: unknown) => unknown;
}

interface FindManyArgs {
  where?: unknown;
  orderBy?: (table: typeof subscriptions, ops: OrderByOps) => unknown[];
  columns?: Record<string, boolean>;
}

interface FindFirstArgs {
  where?: unknown;
}

interface HarnessOptions {
  rows?: SubscriptionRow[];
  found?: SubscriptionRow | null;
  created?: SubscriptionRow | null;
  updated?: SubscriptionRow | null;
  deleted?: { id: string } | null;
  rollupRows?: Partial<SubscriptionRow>[];
  insertError?: unknown;
  updateError?: unknown;
}

function makeHarness(opts: HarnessOptions = {}) {
  const findMany = vi.fn(async (_args: FindManyArgs) => {
    if (opts.rollupRows) {
      return opts.rollupRows.map((row) => ({
        category: 'ai_tool',
        priceMicroUsd: 0,
        billingCycle: 'monthly',
        isActive: true,
        ...row,
      }));
    }
    return opts.rows ?? [];
  });
  const findFirst = vi.fn(async (_args: FindFirstArgs) => {
    if (opts.found !== undefined) return opts.found;
    return makeRow();
  });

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
          if (opts.insertError) throw opts.insertError;
          if (opts.created === null) return [];
          if (opts.created) return [opts.created];
          return [makeRow(values as Partial<SubscriptionRow>)];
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
              if (opts.updateError) throw opts.updateError;
              if (opts.updated === null) return [];
              if (opts.updated) return [opts.updated];
              return [makeRow(patch as Partial<SubscriptionRow>)];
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
          return [{ id: SUB_ID }];
        }),
      };
    }),
  }));

  const db = {
    query: {
      subscriptions: { findMany, findFirst },
    },
    insert,
    update,
    delete: deleteFn,
  };

  const service = new SubscriptionsService(db as never);
  return {
    service,
    db,
    findMany,
    findFirst,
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

describe('SubscriptionsService.list', () => {
  it('queries by userId, orders active first, and maps DB rows to Subscription DTOs', async () => {
    const { service, findMany } = makeHarness({
      rows: [
        makeRow(),
        makeRow({
          id: SECOND_SUB_ID,
          name: 'Annual SaaS',
          vendor: null,
          category: 'saas',
          priceMicroUsd: 120_000_000,
          billingCycle: 'yearly',
          nextRenewalAt: new Date('2027-01-06T12:00:00.000Z'),
          isActive: false,
        }),
      ],
    });

    const result = await service.list(USER_ID);

    expect(result).toEqual([
      {
        id: SUB_ID,
        name: 'Cursor Pro',
        vendor: 'Anysphere',
        category: 'ai_tool',
        priceMicroUsd: 20_000_000,
        monthlyMicroUsd: 20_000_000,
        currency: 'usd',
        billingCycle: 'monthly',
        nextRenewalAt: null,
        isActive: true,
        createdAt: '2026-12-25T10:00:00.000Z',
        updatedAt: '2026-12-25T10:00:00.000Z',
      },
      {
        id: SECOND_SUB_ID,
        name: 'Annual SaaS',
        vendor: null,
        category: 'saas',
        priceMicroUsd: 120_000_000,
        monthlyMicroUsd: 10_000_000,
        currency: 'usd',
        billingCycle: 'yearly',
        nextRenewalAt: '2027-01-06T12:00:00.000Z',
        isActive: false,
        createdAt: '2026-12-25T10:00:00.000Z',
        updatedAt: '2026-12-25T10:00:00.000Z',
      },
    ]);
    expect(
      subscriptionListResponseSchema.parse({ subscriptions: result }),
    ).toEqual({
      subscriptions: result,
    });

    const args = findMany.mock.calls[0]?.[0];
    const whereQuery = toSql(args?.where);
    expect(whereQuery.sql).toBe('"subscriptions"."user_id" = $1');
    expect(whereQuery.params).toEqual([USER_ID]);
    const order = args?.orderBy?.(subscriptions, {
      desc: (column) => ({ dir: 'desc', column }),
      asc: (column) => ({ dir: 'asc', column }),
    });
    expect(order).toEqual([
      { dir: 'desc', column: subscriptions.isActive },
      { dir: 'asc', column: subscriptions.createdAt },
      { dir: 'asc', column: subscriptions.id },
    ]);
  });

  it('returns an empty list when the user has no subscriptions', async () => {
    const { service } = makeHarness({ rows: [] });

    await expect(service.list(USER_ID)).resolves.toEqual([]);
  });
});

describe('SubscriptionsService.get', () => {
  it('filters by both id and userId and maps the found row', async () => {
    const { service, findFirst } = makeHarness({ found: makeRow() });

    const result = await service.get(USER_ID, SUB_ID);

    expect(result.id).toBe(SUB_ID);
    expect(subscriptionSchema.parse(result)).toEqual(result);
    expect(toSql(findFirst.mock.calls[0]?.[0]?.where)).toEqual({
      sql: '("subscriptions"."id" = $1 and "subscriptions"."user_id" = $2)',
      params: [SUB_ID, USER_ID],
      typings: ['uuid', 'uuid'],
    });
  });

  it('throws NotFoundException for a missing or foreign subscription', async () => {
    const { service } = makeHarness({ found: null });

    await expect(service.get(USER_ID, SUB_ID)).rejects.toThrow(
      new NotFoundException('Subscription not found'),
    );
  });
});

describe('SubscriptionsService.create', () => {
  it('stores trimmed values, µUSD price, noon-UTC renewal date and defaults', async () => {
    const { service, insert, inserted } = makeHarness({
      created: makeRow({ nextRenewalAt: new Date('2027-01-06T12:00:00.000Z') }),
    });

    const input = makeCreateInput({ nextRenewalAt: '2027-01-06' });
    const result = await service.create(USER_ID, input);

    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.table).toBe(subscriptions);
    expect(inserted[0]?.values).toEqual({
      userId: USER_ID,
      name: 'Cursor Pro',
      vendor: 'Anysphere',
      category: 'ai_tool',
      priceMicroUsd: 20_000_000,
      currency: 'usd',
      billingCycle: 'monthly',
      nextRenewalAt: new Date('2027-01-06T12:00:00.000Z'),
      isActive: true,
    });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      id: SUB_ID,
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
    });
    expect(subscriptionSchema.parse(result)).toEqual(result);
  });

  it('stores null renewal and null vendor for omitted domain/whitespace vendor', async () => {
    const { service, inserted } = makeHarness({
      created: makeRow({ vendor: null, nextRenewalAt: null }),
    });

    const input = makeCreateInput({ vendor: '   ' });
    await service.create(USER_ID, input);

    const values = inserted[0]?.values;
    expect(values?.vendor).toBeNull();
    expect(values?.nextRenewalAt).toBeNull();
    expect(values?.currency).toBe('usd');
    expect(values?.isActive).toBe(true);
  });

  it('throws when the insert returns no row', async () => {
    const { service } = makeHarness({ created: null });

    await expect(service.create(USER_ID, makeCreateInput())).rejects.toThrow(
      'Failed to create subscription',
    );
  });

  it('maps direct or Drizzle-wrapped 23505 to ConflictException 409 and rethrows others', async () => {
    const wrapped = Object.assign(new Error('Failed query'), {
      cause: Object.assign(new Error('duplicate key'), { code: '23505' }),
    });
    for (const insertError of [
      Object.assign(new Error('duplicate key'), { code: '23505' }),
      wrapped,
    ]) {
      const duplicate = makeHarness({ insertError });
      await expect(
        duplicate.service.create(USER_ID, makeCreateInput()),
      ).rejects.toThrow(
        new ConflictException('A subscription with this name already exists'),
      );
    }

    const other = makeHarness({
      insertError: Object.assign(new Error('disk full'), { code: '53100' }),
    });
    await expect(
      other.service.create(USER_ID, makeCreateInput()),
    ).rejects.toThrow('disk full');
  });
});

describe('SubscriptionsService.update', () => {
  it('applies only provided keys and sets updatedAt', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-25T12:00:00.000Z'));
      const { service, update, updates, updateWhere } = makeHarness({
        updated: makeRow({
          name: 'Renamed',
          updatedAt: new Date('2026-12-25T12:00:00.000Z'),
        }),
      });

      const input: UpdateSubscriptionInput = { name: 'Renamed' };
      const result = await service.update(USER_ID, SUB_ID, input);

      expect(update).toHaveBeenCalledTimes(1);
      const patch = updates[0]?.patch;
      expect(Object.keys(patch ?? {}).sort()).toEqual(['name', 'updatedAt']);
      expect(patch?.name).toBe('Renamed');
      expect(patch?.updatedAt).toEqual(new Date('2026-12-25T12:00:00.000Z'));
      expect(patch).not.toHaveProperty('priceMicroUsd');
      expect(patch).not.toHaveProperty('billingCycle');
      expect(patch).not.toHaveProperty('isActive');
      expect(patch).not.toHaveProperty('currency');

      expect(toSql(updateWhere[0])).toEqual({
        sql: '("subscriptions"."id" = $1 and "subscriptions"."user_id" = $2)',
        params: [SUB_ID, USER_ID],
        typings: ['uuid', 'uuid'],
      });
      expect(result.name).toBe('Renamed');
      expect(result.updatedAt).toBe('2026-12-25T12:00:00.000Z');
      expect(subscriptionSchema.parse(result)).toEqual(result);
    } finally {
      vi.useRealTimers();
    }
  });

  it('converts priceUsd, normalizes vendor, anchors renewal and clears with null', async () => {
    const { service, updates } = makeHarness({
      updated: makeRow({
        priceMicroUsd: 25_000_000,
        nextRenewalAt: null,
        vendor: 'New Vendor',
        updatedAt: UPDATED_AT,
      }),
    });

    const result = await service.update(USER_ID, SUB_ID, {
      priceUsd: '25.00',
      vendor: '  New Vendor  ',
      nextRenewalAt: '2027-02-01',
    });

    const patch = updates[0]?.patch;
    expect(patch?.priceMicroUsd).toBe(25_000_000);
    expect(patch?.vendor).toBe('New Vendor');
    expect(patch?.nextRenewalAt).toEqual(new Date('2027-02-01T12:00:00.000Z'));
    expect(patch?.updatedAt).toBeInstanceOf(Date);
    expect(result.monthlyMicroUsd).toBe(25_000_000);

    const cleared = makeHarness({
      updated: makeRow({ nextRenewalAt: null, vendor: null }),
    });
    await cleared.service.update(USER_ID, SUB_ID, {
      nextRenewalAt: null,
      vendor: '   ',
    });
    expect(cleared.updates[0]?.patch?.nextRenewalAt).toBeNull();
    expect(cleared.updates[0]?.patch?.vendor).toBeNull();
    expect(Object.keys(cleared.updates[0]?.patch ?? {}).sort()).toEqual([
      'nextRenewalAt',
      'updatedAt',
      'vendor',
    ]);
  });

  it('throws NotFoundException when updating a missing or foreign subscription', async () => {
    const { service, updateWhere } = makeHarness({ updated: null });

    await expect(
      service.update(USER_ID, SUB_ID, { isActive: false }),
    ).rejects.toThrow(new NotFoundException('Subscription not found'));
    expect(toSql(updateWhere[0]).params).toEqual([SUB_ID, USER_ID]);
  });

  it('maps a unique-name violation (23505) on update to ConflictException 409', async () => {
    const { service } = makeHarness({
      updateError: Object.assign(new Error('Failed query'), {
        cause: Object.assign(new Error('duplicate key'), { code: '23505' }),
      }),
    });

    await expect(
      service.update(USER_ID, SUB_ID, { name: 'Annual SaaS' }),
    ).rejects.toThrow(
      new ConflictException('A subscription with this name already exists'),
    );
  });
});

describe('SubscriptionsService.remove', () => {
  it('deletes by both id and userId and resolves on deleted row', async () => {
    const { service, deleteFn, deletes } = makeHarness({
      deleted: { id: SUB_ID },
    });

    await expect(service.remove(USER_ID, SUB_ID)).resolves.toBeUndefined();

    expect(deleteFn).toHaveBeenCalledTimes(1);
    expect(deletes[0]?.table).toBe(subscriptions);
    expect(toSql(deletes[0]?.where)).toEqual({
      sql: '("subscriptions"."id" = $1 and "subscriptions"."user_id" = $2)',
      params: [SUB_ID, USER_ID],
      typings: ['uuid', 'uuid'],
    });
  });

  it('throws NotFoundException when delete returns no row', async () => {
    const { service } = makeHarness({ deleted: null });

    await expect(service.remove(USER_ID, SUB_ID)).rejects.toThrow(
      new NotFoundException('Subscription not found'),
    );
  });
});

describe('SubscriptionsService.rollup', () => {
  it('queries active rows for the user and delegates to buildSubscriptionRollup', async () => {
    const { service, findMany } = makeHarness({
      rollupRows: [
        {
          category: 'hosting',
          priceMicroUsd: 12_000_000,
          billingCycle: 'weekly',
        },
        {
          category: 'ai_tool',
          priceMicroUsd: 20_000_000,
          billingCycle: 'monthly',
        },
        {
          category: 'saas',
          priceMicroUsd: 120_000_000,
          billingCycle: 'yearly',
        },
      ],
    });

    const result = await service.rollup(USER_ID);

    expect(result).toEqual({
      monthlyTotalMicroUsd: 82_000_000,
      activeCount: 3,
      byCategory: [
        { category: 'hosting', count: 1, monthlyMicroUsd: 52_000_000 },
        { category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 },
        { category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 },
      ],
    });
    expect(subscriptionRollupResponseSchema.parse(result)).toEqual(result);

    const args = findMany.mock.calls[0]?.[0];
    const whereQuery = toSql(args?.where);
    expect(whereQuery.sql).toBe(
      '("subscriptions"."user_id" = $1 and "subscriptions"."is_active" = $2)',
    );
    expect(whereQuery.params).toEqual([USER_ID, true]);
    expect(args?.columns).toEqual({
      category: true,
      priceMicroUsd: true,
      billingCycle: true,
      isActive: true,
    });
  });

  it('returns an empty rollup when there are no active subscriptions', async () => {
    const { service } = makeHarness({ rollupRows: [] });

    await expect(service.rollup(USER_ID)).resolves.toEqual({
      monthlyTotalMicroUsd: 0,
      activeCount: 0,
      byCategory: [],
    });
  });
});
