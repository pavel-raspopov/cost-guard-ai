import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  microUsdToUsd,
  usdToMicroUsd,
  type Connection,
  type CreateConnectionInput,
  type SyncConnectionResponse,
} from '@costguard/shared';
import { DB } from '../../db/db.module.js';
import type { Db } from '../../db/client.js';
import {
  providerConnections,
  usageTransactions,
  type ProviderConnection,
} from '../../db/schema.js';
import { ApiKeyCipher } from '../../common/crypto/api-key-cipher.js';
import { OpenRouterClient } from './openrouter.client.js';

const SUPPORTED_PROVIDER = 'openrouter';

export interface SyncTarget {
  id: string;
  userId: string;
}

/** sha256(connectionId | occurredAt ISO | amount USD) — idempotent sync key. */
export function buildDedupeHash(
  connectionId: string,
  occurredAtIso: string,
  costUsd: string,
): string {
  return createHash('sha256')
    .update(`${connectionId}|${occurredAtIso}|${costUsd}`)
    .digest('hex');
}

@Injectable()
export class ConnectionsService {
  private readonly logger = new Logger(ConnectionsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly cipher: ApiKeyCipher,
    private readonly openRouter: OpenRouterClient,
  ) {}

  private toConnection(row: ProviderConnection): Connection {
    return {
      id: row.id,
      provider: row.provider as Connection['provider'],
      label: row.label,
      lastSnapshotUsageMicroUsd:
        row.lastSnapshotUsage === null
          ? null
          : usdToMicroUsd(row.lastSnapshotUsage),
      lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async list(userId: string): Promise<Connection[]> {
    const rows = await this.db.query.providerConnections.findMany({
      where: eq(providerConnections.userId, userId),
      orderBy: (t, { asc }) => [asc(t.createdAt)],
    });
    return rows.map((row) => this.toConnection(row));
  }

  /** Active OpenRouter connections for the scheduled BullMQ sync fan-out. */
  async listActiveSyncTargets(): Promise<SyncTarget[]> {
    const rows = await this.db.query.providerConnections.findMany({
      where: and(
        eq(providerConnections.isActive, true),
        eq(providerConnections.provider, SUPPORTED_PROVIDER),
      ),
      columns: { id: true, userId: true },
    });
    return rows.map((row) => ({ id: row.id, userId: row.userId }));
  }

  async create(
    userId: string,
    input: CreateConnectionInput,
  ): Promise<Connection> {
    if (input.provider !== SUPPORTED_PROVIDER) {
      throw new BadRequestException('Only OpenRouter connections are supported');
    }

    // Validate the key + capture the first snapshot before touching the DB, so
    // a rejected key or a transient OpenRouter failure stores nothing.
    const usage = await this.openRouter.getKeyUsage(input.apiKey);
    const encryptedApiKey = this.cipher.encrypt(input.apiKey);
    const now = new Date();
    const snapshotUsd = microUsdToUsd(usage.snapshotMicroUsd);

    const row = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(providerConnections)
        .values({
          userId,
          provider: input.provider,
          label: input.label,
          encryptedApiKey,
          lastSnapshotUsage: snapshotUsd,
          lastSyncedAt: now,
          isActive: true,
        })
        .returning();
      if (!created) {
        throw new Error('Failed to create provider connection');
      }

      if (usage.snapshotMicroUsd > 0) {
        await tx
          .insert(usageTransactions)
          .values({
            userId,
            connectionId: created.id,
            source: 'api_sync',
            provider: input.provider,
            model: null,
            tokensPrompt: 0,
            tokensCompletion: 0,
            costUsd: snapshotUsd,
            occurredAt: now,
            note: null,
            dedupeHash: buildDedupeHash(created.id, now.toISOString(), snapshotUsd),
          })
          .onConflictDoNothing();
      }
      return created;
    });

    return this.toConnection(row);
  }

  async sync(userId: string, connectionId: string): Promise<SyncConnectionResponse> {
    const existing = await this.db.query.providerConnections.findFirst({
      where: and(
        eq(providerConnections.id, connectionId),
        eq(providerConnections.userId, userId),
      ),
    });
    if (!existing) {
      throw new NotFoundException('Connection not found');
    }
    if (!existing.isActive) {
      throw new BadRequestException('Connection is inactive');
    }

    // HTTP fetch stays outside the DB transaction; the delta is recomputed
    // under a row lock so concurrent syncs cannot double-insert.
    const apiKey = this.cipher.decrypt(existing.encryptedApiKey);
    const fetchStartedAt = new Date();
    const usage = await this.openRouter.getKeyUsage(apiKey);

    let resetDetected = false;
    const result = await this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(providerConnections)
        .where(
          and(
            eq(providerConnections.id, connectionId),
            eq(providerConnections.userId, userId),
          ),
        )
        .for('update');
      if (!locked) {
        throw new NotFoundException('Connection not found');
      }

      // A fetch that started at or before the stored snapshot's capture time
      // is stale: another sync already committed a newer snapshot. Never
      // regress the snapshot or double-count the same usage.
      if (
        locked.lastSyncedAt !== null &&
        fetchStartedAt.getTime() <= locked.lastSyncedAt.getTime()
      ) {
        this.logger.debug(
          `Skipping stale OpenRouter usage fetch for connection ${connectionId} (fetch started ${fetchStartedAt.toISOString()}, stored snapshot ${locked.lastSyncedAt.toISOString()})`,
        );
        return { row: locked, deltaMicroUsd: 0 };
      }

      const now = new Date();
      const previousMicroUsd =
        locked.lastSnapshotUsage === null
          ? 0
          : usdToMicroUsd(locked.lastSnapshotUsage);
      const delta = usage.snapshotMicroUsd - previousMicroUsd;

      if (delta < 0) {
        resetDetected = true;
      } else if (delta > 0) {
        const costUsd = microUsdToUsd(delta);
        await tx
          .insert(usageTransactions)
          .values({
            userId,
            connectionId,
            source: 'api_sync',
            provider: SUPPORTED_PROVIDER,
            model: null,
            tokensPrompt: 0,
            tokensCompletion: 0,
            costUsd,
            occurredAt: now,
            note: null,
            dedupeHash: buildDedupeHash(connectionId, now.toISOString(), costUsd),
          })
          .onConflictDoNothing();
      }

      const [updated] = await tx
        .update(providerConnections)
        .set({
          lastSnapshotUsage: usage.rawUsage,
          lastSyncedAt: fetchStartedAt,
        })
        .where(eq(providerConnections.id, connectionId))
        .returning();
      if (!updated) {
        throw new NotFoundException('Connection not found');
      }
      return { row: updated, deltaMicroUsd: delta > 0 ? delta : 0 };
    });

    if (resetDetected) {
      this.logger.warn(
        `OpenRouter usage decreased for connection ${connectionId}; snapshot reset without a negative transaction`,
      );
    }

    return {
      connection: this.toConnection(result.row),
      synced: result.deltaMicroUsd > 0,
      deltaMicroUsd: result.deltaMicroUsd,
    };
  }

  async remove(userId: string, connectionId: string): Promise<void> {
    const deleted = await this.db
      .delete(providerConnections)
      .where(
        and(
          eq(providerConnections.id, connectionId),
          eq(providerConnections.userId, userId),
        ),
      )
      .returning({ id: providerConnections.id });
    if (deleted.length === 0) {
      throw new NotFoundException('Connection not found');
    }
  }
}
