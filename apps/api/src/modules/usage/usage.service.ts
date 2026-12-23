import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte, lt } from 'drizzle-orm';
import {
  isValidIsoDate,
  microUsdToUsd,
  usdToMicroUsd,
  type CreateUsageEntryInput,
  type UsageAggregatesResponse,
  type UsageEntry,
  type UsageListQuery,
  type UsageListResponse,
  type UsageRangeQuery,
} from '@costguard/shared';
import { DB } from '../../db/db.module.js';
import type { Db } from '../../db/client.js';
import {
  usageTransactions,
  users,
  type UsageTransaction,
} from '../../db/schema.js';
import { aggregateUsageRows } from './usage-aggregates.js';
import { toUsageCsv, type UsageCsvRow } from './usage-csv.js';
import {
  resolveRange,
  resolveTimeZone,
  type ResolvedRange,
} from './usage-range.js';

@Injectable()
export class UsageService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private toEntry(row: UsageTransaction): UsageEntry {
    return {
      id: row.id,
      connectionId: row.connectionId,
      provider: row.provider as UsageEntry['provider'],
      model: row.model,
      source: row.source as UsageEntry['source'],
      tokensPrompt: row.tokensPrompt,
      tokensCompletion: row.tokensCompletion,
      costMicroUsd: usdToMicroUsd(row.costUsd),
      occurredAt: row.occurredAt.toISOString(),
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async rangeFor(
    userId: string,
    input: { from?: string; to?: string },
  ): Promise<ResolvedRange> {
    const user = await this.db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { timezone: true },
    });
    const timeZone = resolveTimeZone(user?.timezone);
    try {
      return resolveRange(input, timeZone);
    } catch (err) {
      if (err instanceof RangeError) {
        throw new BadRequestException(err.message);
      }
      throw err;
    }
  }

  private filtersWhere(
    userId: string,
    range: ResolvedRange,
    filters: { provider?: string; model?: string; source?: string },
  ) {
    const conditions = [
      eq(usageTransactions.userId, userId),
      gte(usageTransactions.occurredAt, range.startUtc),
      lt(usageTransactions.occurredAt, range.endExclusiveUtc),
    ];
    if (filters.provider) {
      conditions.push(eq(usageTransactions.provider, filters.provider));
    }
    if (filters.model) {
      conditions.push(eq(usageTransactions.model, filters.model));
    }
    if (filters.source) {
      conditions.push(eq(usageTransactions.source, filters.source));
    }
    return and(...conditions);
  }

  async list(userId: string, query: UsageListQuery): Promise<UsageListResponse> {
    const range = await this.rangeFor(userId, query);
    const where = this.filtersWhere(userId, range, query);
    const rows = await this.db.query.usageTransactions.findMany({
      where,
      orderBy: (t, { desc }) => [
        desc(t.occurredAt),
        desc(t.createdAt),
        desc(t.id),
      ],
      limit: query.limit,
      offset: query.offset,
    });
    const [countRow] = await this.db
      .select({ total: count() })
      .from(usageTransactions)
      .where(where);
    return {
      transactions: rows.map((row) => this.toEntry(row)),
      total: countRow?.total ?? 0,
    };
  }

  async aggregates(
    userId: string,
    query: UsageRangeQuery,
  ): Promise<UsageAggregatesResponse> {
    const range = await this.rangeFor(userId, query);
    const where = this.filtersWhere(userId, range, query);
    const rows = await this.db.query.usageTransactions.findMany({
      where,
      orderBy: (t, { asc }) => [asc(t.occurredAt)],
    });
    return aggregateUsageRows(rows, {
      from: range.from,
      to: range.to,
      timezone: range.timezone,
    });
  }

  async createManual(
    userId: string,
    input: CreateUsageEntryInput,
  ): Promise<UsageEntry> {
    if (input.source !== 'manual') {
      throw new BadRequestException('Manual entries must use source "manual"');
    }
    if (input.occurredAt && !isValidIsoDate(input.occurredAt)) {
      throw new BadRequestException('occurredAt must be a valid YYYY-MM-DD date');
    }
    const costUsd = microUsdToUsd(usdToMicroUsd(input.costUsd));
    const occurredAt = input.occurredAt
      ? new Date(`${input.occurredAt}T12:00:00.000Z`)
      : new Date();
    const [created] = await this.db
      .insert(usageTransactions)
      .values({
        userId,
        connectionId: null,
        source: 'manual',
        provider: input.provider,
        model: input.model ?? null,
        tokensPrompt: 0,
        tokensCompletion: 0,
        costUsd,
        occurredAt,
        note: input.note ?? null,
        dedupeHash: null,
      })
      .returning();
    if (!created) {
      throw new Error('Failed to create usage entry');
    }
    return this.toEntry(created);
  }

  async exportCsv(
    userId: string,
    query: UsageRangeQuery,
  ): Promise<{ filename: string; csv: string }> {
    const range = await this.rangeFor(userId, query);
    const where = this.filtersWhere(userId, range, query);
    const rows = await this.db.query.usageTransactions.findMany({
      where,
      orderBy: (t, { asc }) => [
        asc(t.occurredAt),
        asc(t.createdAt),
        asc(t.id),
      ],
    });
    const csvRows: UsageCsvRow[] = rows.map((row) => ({
      occurredAt: row.occurredAt,
      provider: row.provider,
      model: row.model,
      source: row.source,
      tokensPrompt: row.tokensPrompt,
      tokensCompletion: row.tokensCompletion,
      costUsd: microUsdToUsd(usdToMicroUsd(row.costUsd)),
      note: row.note,
    }));
    return {
      filename: `costguard-usage-${range.from}-to-${range.to}.csv`,
      csv: toUsageCsv(csvRows),
    };
  }
}
