import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, gte, lt } from 'drizzle-orm';
import {
  budgetScopeRefError,
  usdToMicroUsd,
  type BillingCycle,
  type Budget,
  type BudgetPeriod,
  type BudgetScope,
  type BudgetStatus,
  type BudgetStatusListResponse,
  type CreateBudgetInput,
  type SubscriptionCategory,
  type UpdateBudgetInput,
} from '@costguard/shared';
import type { Db } from '../../db/client.js';
import { DB } from '../../db/db.module.js';
import {
  budgets,
  subscriptions,
  usageTransactions,
  users,
  type Budget as BudgetRow,
} from '../../db/schema.js';
import { resolveTimeZone } from '../usage/usage-range.js';
import {
  resolveBudgetPeriod,
  type ResolvedBudgetPeriod,
} from './budget-period.js';
import {
  computeBudgetSpend,
  evaluateBudgetStatus,
  type SpendSubscriptionRow,
  type SpendUsageRow,
} from './budget-status.js';

const BUDGET_NOT_FOUND = 'Budget not found';

function sortThresholds(thresholds: readonly number[]): number[] {
  return [...thresholds].sort((a, b) => a - b);
}

@Injectable()
export class BudgetsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private toBudget(row: BudgetRow): Budget {
    return {
      id: row.id,
      name: row.name,
      scope: row.scope as BudgetScope,
      scopeRef: row.scopeRef,
      period: row.period as BudgetPeriod,
      limitMicroUsd: row.limitMicroUsd,
      thresholds: sortThresholds(row.thresholds),
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async list(userId: string): Promise<Budget[]> {
    const rows = await this.db.query.budgets.findMany({
      where: eq(budgets.userId, userId),
      orderBy: (t, { desc: descFn, asc: ascFn }) => [
        descFn(t.isActive),
        ascFn(t.createdAt),
        ascFn(t.id),
      ],
    });
    return rows.map((row) => this.toBudget(row));
  }

  async get(userId: string, id: string): Promise<Budget> {
    const row = await this.db.query.budgets.findFirst({
      where: and(eq(budgets.id, id), eq(budgets.userId, userId)),
    });
    if (!row) throw new NotFoundException(BUDGET_NOT_FOUND);
    return this.toBudget(row);
  }

  async create(userId: string, input: CreateBudgetInput): Promise<Budget> {
    const [created] = await this.db
      .insert(budgets)
      .values({
        userId,
        name: input.name,
        scope: input.scope,
        scopeRef: input.scope === 'total' ? null : input.scopeRef!,
        period: input.period,
        limitMicroUsd: usdToMicroUsd(input.limitUsd),
        thresholds: sortThresholds(input.thresholds),
        isActive: input.isActive,
      })
      .returning();
    if (!created) throw new Error('Failed to create budget');
    return this.toBudget(created);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateBudgetInput,
  ): Promise<Budget> {
    const existing = await this.db.query.budgets.findFirst({
      where: and(eq(budgets.id, id), eq(budgets.userId, userId)),
    });
    if (!existing) throw new NotFoundException(BUDGET_NOT_FOUND);

    const resultingScope = (input.scope ?? existing.scope) as BudgetScope;
    let resultingScopeRef =
      input.scopeRef !== undefined ? input.scopeRef : existing.scopeRef;
    if (resultingScope === 'total' && input.scopeRef === undefined) {
      resultingScopeRef = null;
    }
    const scopeRefIssue = budgetScopeRefError(
      resultingScope,
      resultingScopeRef,
    );
    if (scopeRefIssue) throw new BadRequestException(scopeRefIssue);

    const patch: Partial<typeof budgets.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.name !== undefined) patch.name = input.name;
    if (input.scope !== undefined) patch.scope = input.scope;
    if (input.scope !== undefined || input.scopeRef !== undefined) {
      patch.scopeRef = resultingScope === 'total' ? null : resultingScopeRef;
    }
    if (input.period !== undefined) patch.period = input.period;
    if (input.limitUsd !== undefined) {
      patch.limitMicroUsd = usdToMicroUsd(input.limitUsd);
    }
    if (input.thresholds !== undefined) {
      patch.thresholds = sortThresholds(input.thresholds);
    }
    if (input.isActive !== undefined) patch.isActive = input.isActive;

    const [updated] = await this.db
      .update(budgets)
      .set(patch)
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
      .returning();
    if (!updated) throw new NotFoundException(BUDGET_NOT_FOUND);
    return this.toBudget(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    const [deleted] = await this.db
      .delete(budgets)
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
      .returning({ id: budgets.id });
    if (!deleted) throw new NotFoundException(BUDGET_NOT_FOUND);
  }

  async status(
    userId: string,
    now: Date = new Date(),
  ): Promise<BudgetStatusListResponse> {
    const user = await this.db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { timezone: true },
    });
    const timezone = resolveTimeZone(user?.timezone);

    const budgetRows = await this.db.query.budgets.findMany({
      where: eq(budgets.userId, userId),
      orderBy: (t, { desc: descFn, asc: ascFn }) => [
        descFn(t.isActive),
        ascFn(t.createdAt),
        ascFn(t.id),
      ],
    });
    if (budgetRows.length === 0) {
      return { timezone, generatedAt: now.toISOString(), budgets: [] };
    }

    const periods = new Map<BudgetPeriod, ResolvedBudgetPeriod>();
    const periodFor = (period: BudgetPeriod): ResolvedBudgetPeriod => {
      const cached = periods.get(period);
      if (cached) return cached;
      const resolved = resolveBudgetPeriod(period, timezone, now);
      periods.set(period, resolved);
      return resolved;
    };

    const resolvedBudgets = budgetRows.map((row) => {
      const budget = this.toBudget(row);
      return { budget, period: periodFor(budget.period) };
    });
    const earliestStart = new Date(
      Math.min(
        ...resolvedBudgets.map((item) => item.period.startUtc.getTime()),
      ),
    );
    const latestEndExclusive = new Date(
      Math.max(
        ...resolvedBudgets.map((item) => item.period.endExclusiveUtc.getTime()),
      ),
    );

    const subscriptionRows = await this.db.query.subscriptions.findMany({
      where: and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.isActive, true),
      ),
      columns: {
        category: true,
        priceMicroUsd: true,
        billingCycle: true,
        isActive: true,
      },
    });
    const spendSubscriptions: SpendSubscriptionRow[] = subscriptionRows.map(
      (row) => ({
        category: row.category as SubscriptionCategory,
        priceMicroUsd: row.priceMicroUsd,
        billingCycle: row.billingCycle as BillingCycle,
        isActive: row.isActive,
      }),
    );

    const usageRows = await this.db.query.usageTransactions.findMany({
      where: and(
        eq(usageTransactions.userId, userId),
        gte(usageTransactions.occurredAt, earliestStart),
        lt(usageTransactions.occurredAt, latestEndExclusive),
      ),
      columns: {
        provider: true,
        costUsd: true,
        occurredAt: true,
      },
    });
    const spendUsage: SpendUsageRow[] = usageRows.map((row) => ({
      provider: row.provider,
      costUsd: row.costUsd,
      occurredAt: row.occurredAt,
    }));

    const statuses: BudgetStatus[] = resolvedBudgets.map(
      ({ budget, period }) => {
        const spentMicroUsd = computeBudgetSpend(
          budget,
          spendUsage,
          spendSubscriptions,
          period,
        );
        return evaluateBudgetStatus(budget, spentMicroUsd, period);
      },
    );

    return { timezone, generatedAt: now.toISOString(), budgets: statuses };
  }
}
