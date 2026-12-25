import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import { alertEvents, budgets } from '../../db/schema.js';
import { AlertsService } from './alerts.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const ALERT_ID = '4e8c1b55-8b5f-4c73-ad64-af702dae3b12';
const SECOND_ALERT_ID = '5f9d2c66-9c6a-4d84-be75-b0813ebf4c23';
const BUDGET_ID = '6a1d3f9b-2c4e-4d6f-8a70-9b1c2d3e4f50';

const dialect = new PgDialect();
function toSql(expr: unknown) {
  return dialect.sqlToQuery(expr as SQL);
}

interface AlertRow {
  id: string;
  budgetId: string;
  budgetName: string;
  thresholdPct: number;
  periodKey: string;
  message: string;
  deliveredAt: Date;
  createdAt: Date;
}

function makeRow(overrides: Partial<AlertRow> = {}): AlertRow {
  return {
    id: ALERT_ID,
    budgetId: BUDGET_ID,
    budgetName: 'Total monthly',
    thresholdPct: 80,
    periodKey: '2026-12',
    message: 'Total monthly reached 80% of its limit',
    deliveredAt: new Date('2026-12-25T10:00:00.000Z'),
    createdAt: new Date('2026-12-25T10:00:00.000Z'),
    ...overrides,
  };
}

function makeHarness(rows: AlertRow[]) {
  const limit = vi.fn(async (_limit: number) => rows);
  const orderBy = vi.fn((..._exprs: unknown[]) => ({ limit }));
  const where = vi.fn((_expr: unknown) => ({ orderBy }));
  const innerJoin = vi.fn((_table: unknown, _on: unknown) => ({ where }));
  const from = vi.fn((_table: unknown) => ({ innerJoin }));
  const select = vi.fn((_fields: Record<string, unknown>) => ({ from }));
  const db = { select };
  return { db, select, from, innerJoin, where, orderBy, limit };
}

describe('AlertsService', () => {
  it('list() selects joined alert rows, filters by userId, orders newest first, applies limit, and maps dates to ISO', async () => {
    const rows = [
      makeRow(),
      makeRow({
        id: SECOND_ALERT_ID,
        thresholdPct: 50,
        deliveredAt: new Date('2026-12-25T09:00:00.000Z'),
        createdAt: new Date('2026-12-25T09:00:00.000Z'),
      }),
    ];
    const harness = makeHarness(rows);
    const service = new AlertsService(harness.db as never);

    const result = await service.list(USER_ID, 25);

    expect(harness.select).toHaveBeenCalledTimes(1);
    expect(Object.keys(harness.select.mock.calls[0]![0] as object)).toEqual([
      'id',
      'budgetId',
      'budgetName',
      'thresholdPct',
      'periodKey',
      'message',
      'deliveredAt',
      'createdAt',
    ]);
    expect(harness.from).toHaveBeenCalledWith(alertEvents);
    expect(harness.innerJoin).toHaveBeenCalledWith(budgets, expect.anything());
    const joinSql = toSql(harness.innerJoin.mock.calls[0]![1]);
    expect(joinSql.sql).toContain('"alert_events"."budget_id"');
    expect(joinSql.sql).toContain('"budgets"."id"');

    const whereSql = toSql(harness.where.mock.calls[0]![0]);
    expect(whereSql.sql).toContain('"alert_events"."user_id"');
    expect(whereSql.params).toEqual([USER_ID]);

    expect(harness.orderBy).toHaveBeenCalledTimes(1);
    const orderArgs = harness.orderBy.mock.calls[0]!;
    expect(orderArgs).toHaveLength(3);
    const orderSql = orderArgs.map((arg) => toSql(arg));
    expect(orderSql[0]!.sql).toContain('"alert_events"."delivered_at"');
    expect(orderSql[0]!.sql).toMatch(/desc/i);
    expect(orderSql[1]!.sql).toContain('"alert_events"."created_at"');
    expect(orderSql[1]!.sql).toMatch(/desc/i);
    expect(orderSql[2]!.sql).toContain('"alert_events"."id"');
    expect(orderSql[2]!.sql).toMatch(/desc/i);

    expect(harness.limit).toHaveBeenCalledWith(25);
    expect(result).toEqual([
      {
        id: ALERT_ID,
        budgetId: BUDGET_ID,
        budgetName: 'Total monthly',
        thresholdPct: 80,
        periodKey: '2026-12',
        message: 'Total monthly reached 80% of its limit',
        deliveredAt: '2026-12-25T10:00:00.000Z',
        createdAt: '2026-12-25T10:00:00.000Z',
      },
      {
        id: SECOND_ALERT_ID,
        budgetId: BUDGET_ID,
        budgetName: 'Total monthly',
        thresholdPct: 50,
        periodKey: '2026-12',
        message: 'Total monthly reached 80% of its limit',
        deliveredAt: '2026-12-25T09:00:00.000Z',
        createdAt: '2026-12-25T09:00:00.000Z',
      },
    ]);
  });

  it('list() returns [] for no rows', async () => {
    const harness = makeHarness([]);
    const service = new AlertsService(harness.db as never);

    await expect(service.list(USER_ID, 50)).resolves.toEqual([]);
    expect(harness.limit).toHaveBeenCalledWith(50);
  });
});
