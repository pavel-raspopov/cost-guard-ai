import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import type { AlertEvent } from '@costguard/shared';
import type { Db } from '../../db/client.js';
import { DB } from '../../db/db.module.js';
import { alertEvents, budgets } from '../../db/schema.js';

@Injectable()
export class AlertsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async list(userId: string, limit: number): Promise<AlertEvent[]> {
    const rows = await this.db
      .select({
        id: alertEvents.id,
        budgetId: alertEvents.budgetId,
        budgetName: budgets.name,
        thresholdPct: alertEvents.thresholdPct,
        periodKey: alertEvents.periodKey,
        message: alertEvents.message,
        deliveredAt: alertEvents.deliveredAt,
        createdAt: alertEvents.createdAt,
      })
      .from(alertEvents)
      .innerJoin(budgets, eq(alertEvents.budgetId, budgets.id))
      .where(eq(alertEvents.userId, userId))
      .orderBy(
        desc(alertEvents.deliveredAt),
        desc(alertEvents.createdAt),
        desc(alertEvents.id),
      )
      .limit(limit);
    return rows.map((row) => ({
      ...row,
      deliveredAt: row.deliveredAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
