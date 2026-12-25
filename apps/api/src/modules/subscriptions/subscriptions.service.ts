import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import {
  buildSubscriptionRollup,
  toMonthlyMicroUsd,
  usdToMicroUsd,
  type BillingCycle,
  type CreateSubscriptionInput,
  type Subscription,
  type SubscriptionCategory,
  type SubscriptionRollupResponse,
  type UpdateSubscriptionInput,
} from '@costguard/shared';
import { isUniqueViolation } from '../../common/utils/pg-errors.js';
import type { Db } from '../../db/client.js';
import { DB } from '../../db/db.module.js';
import {
  subscriptions,
  type Subscription as SubscriptionRow,
} from '../../db/schema.js';

const DUPLICATE_NAME_MESSAGE = 'A subscription with this name already exists';

function renewalToDate(
  value: string | null | undefined,
): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return new Date(`${value}T12:00:00.000Z`);
}

function normalizeVendor(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class SubscriptionsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private toSubscription(row: SubscriptionRow): Subscription {
    const billingCycle = row.billingCycle as BillingCycle;
    return {
      id: row.id,
      name: row.name,
      vendor: row.vendor,
      category: row.category as SubscriptionCategory,
      priceMicroUsd: row.priceMicroUsd,
      monthlyMicroUsd: toMonthlyMicroUsd(row.priceMicroUsd, billingCycle),
      currency: row.currency as Subscription['currency'],
      billingCycle,
      nextRenewalAt: row.nextRenewalAt ? row.nextRenewalAt.toISOString() : null,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async list(userId: string): Promise<Subscription[]> {
    const rows = await this.db.query.subscriptions.findMany({
      where: eq(subscriptions.userId, userId),
      orderBy: (t, { desc: descFn, asc: ascFn }) => [
        descFn(t.isActive),
        ascFn(t.createdAt),
        ascFn(t.id),
      ],
    });
    return rows.map((row) => this.toSubscription(row));
  }

  async get(userId: string, id: string): Promise<Subscription> {
    const row = await this.db.query.subscriptions.findFirst({
      where: and(eq(subscriptions.id, id), eq(subscriptions.userId, userId)),
    });
    if (!row) throw new NotFoundException('Subscription not found');
    return this.toSubscription(row);
  }

  async create(
    userId: string,
    input: CreateSubscriptionInput,
  ): Promise<Subscription> {
    let created: SubscriptionRow | undefined;
    try {
      [created] = await this.db
        .insert(subscriptions)
        .values({
          userId,
          name: input.name,
          vendor: normalizeVendor(input.vendor) ?? null,
          category: input.category,
          priceMicroUsd: usdToMicroUsd(input.priceUsd),
          currency: input.currency,
          billingCycle: input.billingCycle,
          nextRenewalAt: renewalToDate(input.nextRenewalAt) ?? null,
          isActive: input.isActive,
        })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(DUPLICATE_NAME_MESSAGE);
      }
      throw err;
    }
    if (!created) throw new Error('Failed to create subscription');
    return this.toSubscription(created);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateSubscriptionInput,
  ): Promise<Subscription> {
    const patch: Partial<typeof subscriptions.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.name !== undefined) patch.name = input.name;
    if (input.vendor !== undefined)
      patch.vendor = normalizeVendor(input.vendor) ?? null;
    if (input.category !== undefined) patch.category = input.category;
    if (input.priceUsd !== undefined)
      patch.priceMicroUsd = usdToMicroUsd(input.priceUsd);
    if (input.currency !== undefined) patch.currency = input.currency;
    if (input.billingCycle !== undefined)
      patch.billingCycle = input.billingCycle;
    if (input.nextRenewalAt !== undefined) {
      patch.nextRenewalAt = renewalToDate(input.nextRenewalAt) ?? null;
    }
    if (input.isActive !== undefined) patch.isActive = input.isActive;

    let updated: SubscriptionRow | undefined;
    try {
      [updated] = await this.db
        .update(subscriptions)
        .set(patch)
        .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, userId)))
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException(DUPLICATE_NAME_MESSAGE);
      }
      throw err;
    }
    if (!updated) throw new NotFoundException('Subscription not found');
    return this.toSubscription(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    const [deleted] = await this.db
      .delete(subscriptions)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, userId)))
      .returning({ id: subscriptions.id });
    if (!deleted) throw new NotFoundException('Subscription not found');
  }

  async rollup(userId: string): Promise<SubscriptionRollupResponse> {
    const rows = await this.db.query.subscriptions.findMany({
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
    return buildSubscriptionRollup(
      rows.map((row) => ({
        category: row.category as SubscriptionCategory,
        priceMicroUsd: row.priceMicroUsd,
        billingCycle: row.billingCycle as BillingCycle,
        isActive: row.isActive,
      })),
    );
  }
}
