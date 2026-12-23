import {
  BadRequestException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderConnection } from '../../db/schema.js';
import {
  buildDedupeHash,
  ConnectionsService,
} from './connections.service.js';

beforeEach(() => {
  // Keep test output pristine: the reset/stale cases intentionally log.
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
});

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const OTHER_USER_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const CONNECTION_ID = '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f';
const PLAINTEXT_KEY = ['sk', 'or', 'v1', 'service-spec-key'].join('-');
const ENCRYPTED_KEY = 'v1.encrypted.payload.value';

function makeRow(overrides: Partial<ProviderConnection> = {}): ProviderConnection {
  return {
    id: CONNECTION_ID,
    userId: USER_ID,
    provider: 'openrouter',
    label: 'My OpenRouter key',
    encryptedApiKey: ENCRYPTED_KEY,
    lastSnapshotUsage: '10.000000',
    lastSyncedAt: new Date('2026-12-23T10:00:00.000Z'),
    isActive: true,
    createdAt: new Date('2026-12-23T09:00:00.000Z'),
    ...overrides,
  };
}

interface HarnessOptions {
  findFirst?: ProviderConnection | null;
  findMany?: ProviderConnection[];
  locked?: ProviderConnection | null;
  created?: ProviderConnection;
  updated?: ProviderConnection;
  deleted?: Array<{ id: string }>;
}

function makeHarness(opts: HarnessOptions = {}) {
  const inserted: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  const created = opts.created ?? makeRow();
  const locked = opts.locked === undefined ? makeRow() : opts.locked;
  const updatedRow = opts.updated ?? makeRow();
  const updateSet = vi.fn();

  const tx = {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          for: vi.fn(async () => (locked ? [locked] : [])),
        })),
      })),
    })),
    insert: vi.fn((table: unknown) => ({
      values: vi.fn((values: Record<string, unknown>) => {
        inserted.push({ table, values });
        return {
          returning: vi.fn(async () => [created]),
          onConflictDoNothing: vi.fn(async () => undefined),
        };
      }),
    })),
    update: vi.fn(() => ({
      set: vi.fn((values: Record<string, unknown>) => {
        updateSet.mockImplementation(async () => values);
        return {
          where: vi.fn(() => ({
            returning: vi.fn(async () => [{ ...updatedRow, ...values }]),
          })),
        };
      }),
    })),
  };

  const findFirst = vi.fn(async () => opts.findFirst ?? null);
  const findMany = vi.fn(async () => opts.findMany ?? []);
  const deleteReturning = vi.fn(async () => opts.deleted ?? []);
  const db = {
    query: {
      providerConnections: { findFirst, findMany },
    },
    transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
    delete: vi.fn(() => ({
      where: vi.fn(() => ({ returning: deleteReturning })),
    })),
  };

  const cipher = {
    encrypt: vi.fn(() => ENCRYPTED_KEY),
    decrypt: vi.fn(() => PLAINTEXT_KEY),
  };
  const client = {
    getKeyUsage: vi.fn(async () => ({
      snapshotMicroUsd: 12_000_000,
      rawUsage: '12.000000',
    })),
  };

  const service = new ConnectionsService(db as never, cipher as never, client as never);
  return {
    service,
    db,
    tx,
    cipher,
    client,
    inserted,
    findFirst,
    findMany,
    deleteReturning,
    updateSet,
  };
}

describe('ConnectionsService.list', () => {
  it('maps owned rows to safe DTOs with µUSD snapshot and ISO dates', async () => {
    const { service, findMany } = makeHarness({ findMany: [makeRow()] });
    const rows = await service.list(USER_ID);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.anything() }),
    );
    expect(rows).toEqual([
      {
        id: CONNECTION_ID,
        provider: 'openrouter',
        label: 'My OpenRouter key',
        lastSnapshotUsageMicroUsd: 10_000_000,
        lastSyncedAt: '2026-12-23T10:00:00.000Z',
        isActive: true,
        createdAt: '2026-12-23T09:00:00.000Z',
      },
    ]);
    expect('encryptedApiKey' in rows[0]!).toBe(false);
  });

  it('maps null snapshot/sync fields for a never-synced connection', async () => {
    const { service } = makeHarness({
      findMany: [makeRow({ lastSnapshotUsage: null, lastSyncedAt: null })],
    });
    const [row] = await service.list(USER_ID);
    expect(row?.lastSnapshotUsageMicroUsd).toBeNull();
    expect(row?.lastSyncedAt).toBeNull();
  });
});

describe('ConnectionsService.create', () => {
  it('rejects unsupported providers before calling OpenRouter or the DB', async () => {
    const { service, client, db } = makeHarness();
    await expect(
      service.create(USER_ID, {
        provider: 'openai',
        label: 'OpenAI',
        apiKey: PLAINTEXT_KEY,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(client.getKeyUsage).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('fetches usage, stores only the encrypted key, and records the first-sync transaction', async () => {
    const created = makeRow({
      lastSnapshotUsage: '12.000000',
      lastSyncedAt: new Date('2026-12-23T12:00:00.000Z'),
    });
    const { service, cipher, client, db, inserted } = makeHarness({ created });
    const connection = await service.create(USER_ID, {
      provider: 'openrouter',
      label: 'My OpenRouter key',
      apiKey: PLAINTEXT_KEY,
    });

    expect(client.getKeyUsage).toHaveBeenCalledWith(PLAINTEXT_KEY);
    expect(cipher.encrypt).toHaveBeenCalledWith(PLAINTEXT_KEY);
    expect(db.transaction).toHaveBeenCalled();
    const connectionInsert = inserted[0]!.values;
    expect(connectionInsert.encryptedApiKey).toBe(ENCRYPTED_KEY);
    expect(JSON.stringify(inserted.map((i) => i.values))).not.toContain(PLAINTEXT_KEY);
    expect(connectionInsert.lastSnapshotUsage).toBe('12.000000');
    expect(connectionInsert.lastSyncedAt).toBeInstanceOf(Date);

    const usageInsert = inserted[1]!.values;
    expect(usageInsert.source).toBe('api_sync');
    expect(usageInsert.provider).toBe('openrouter');
    expect(usageInsert.costUsd).toBe('12.000000');
    expect(usageInsert.connectionId).toBe(CONNECTION_ID);
    expect(usageInsert.dedupeHash).toBe(
      createHash('sha256')
        .update(
          `${CONNECTION_ID}|${(usageInsert.occurredAt as Date).toISOString()}|12.000000`,
        )
        .digest('hex'),
    );
    expect(connection.lastSnapshotUsageMicroUsd).toBe(12_000_000);
    expect(connection.lastSyncedAt).toBe('2026-12-23T12:00:00.000Z');
  });

  it('does not create a usage transaction when first-sync usage is zero', async () => {
    const { service, client, inserted } = makeHarness();
    client.getKeyUsage.mockResolvedValueOnce({
      snapshotMicroUsd: 0,
      rawUsage: '0.000000',
    });
    await service.create(USER_ID, {
      provider: 'openrouter',
      label: 'Zero usage',
      apiKey: PLAINTEXT_KEY,
    });
    expect(inserted).toHaveLength(1);
  });

  it('propagates an OpenRouter key rejection and writes nothing', async () => {
    const { service, client, db } = makeHarness();
    client.getKeyUsage.mockRejectedValueOnce(
      new UnprocessableEntityException('OpenRouter rejected the API key'),
    );
    await expect(
      service.create(USER_ID, {
        provider: 'openrouter',
        label: 'Bad key',
        apiKey: PLAINTEXT_KEY,
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe('ConnectionsService.sync', () => {
  it('throws 404 when the connection is missing or owned by another user', async () => {
    const { service } = makeHarness({ findFirst: null });
    await expect(service.sync(OTHER_USER_ID, CONNECTION_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('inserts exactly the positive delta and uses the fetch start time for lastSyncedAt', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-23T12:00:00.000Z'));
      const row = makeRow({ lastSnapshotUsage: '10.000000' });
      const { service, cipher, client, inserted } = makeHarness({
        findFirst: row,
        locked: row,
        updated: row,
      });
      client.getKeyUsage.mockImplementationOnce(async () => {
        vi.setSystemTime(new Date('2026-12-23T12:00:05.000Z'));
        return {
          snapshotMicroUsd: 12_500_000,
          rawUsage: '12.500000',
        };
      });

      const result = await service.sync(USER_ID, CONNECTION_ID);

      expect(cipher.decrypt).toHaveBeenCalledWith(ENCRYPTED_KEY);
      expect(client.getKeyUsage).toHaveBeenCalledWith(PLAINTEXT_KEY);
      expect(result.synced).toBe(true);
      expect(result.deltaMicroUsd).toBe(2_500_000);
      expect(inserted).toHaveLength(1);
      const usage = inserted[0]!.values;
      expect(usage.costUsd).toBe('2.500000');
      expect(usage.source).toBe('api_sync');
      expect(usage.dedupeHash).toBe(
        buildDedupeHash(
          CONNECTION_ID,
          (usage.occurredAt as Date).toISOString(),
          '2.500000',
        ),
      );
      expect((usage.occurredAt as Date).toISOString()).toBe(
        '2026-12-23T12:00:05.000Z',
      );
      expect(result.connection.lastSnapshotUsageMicroUsd).toBe(12_500_000);
      expect(result.connection.lastSyncedAt).toBe('2026-12-23T12:00:00.000Z');
      expect(result.connection.lastSyncedAt).not.toBe(
        (usage.occurredAt as Date).toISOString(),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips the transaction when usage is unchanged but refreshes lastSyncedAt', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-23T12:00:00.000Z'));
      const row = makeRow({ lastSnapshotUsage: '10.000000' });
      const { service, client, inserted } = makeHarness({
        findFirst: row,
        locked: row,
        updated: row,
      });
      client.getKeyUsage.mockResolvedValueOnce({
        snapshotMicroUsd: 10_000_000,
        rawUsage: '10.000000',
      });
      const result = await service.sync(USER_ID, CONNECTION_ID);
      expect(inserted).toHaveLength(0);
      expect(result.synced).toBe(false);
      expect(result.deltaMicroUsd).toBe(0);
      expect(result.connection.lastSyncedAt).toBe('2026-12-23T12:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats a lower snapshot as a reset when the fetch started after the stored snapshot', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-23T12:00:00.000Z'));
      const row = makeRow({ lastSnapshotUsage: '10.000000' });
      const { service, client, inserted } = makeHarness({
        findFirst: row,
        locked: row,
        updated: row,
      });
      client.getKeyUsage.mockResolvedValueOnce({
        snapshotMicroUsd: 1_000_000,
        rawUsage: '1.000000',
      });
      const result = await service.sync(USER_ID, CONNECTION_ID);
      expect(inserted).toHaveLength(0);
      expect(result.synced).toBe(false);
      expect(result.deltaMicroUsd).toBe(0);
      expect(result.connection.lastSnapshotUsageMicroUsd).toBe(1_000_000);
      expect(result.connection.lastSyncedAt).toBe('2026-12-23T12:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores a stale fetch that started before the committed snapshot (no insert, no update)', async () => {
    vi.useFakeTimers();
    try {
      let state = makeRow({
        lastSnapshotUsage: '10.000000',
        lastSyncedAt: new Date('2026-12-23T11:00:00.000Z'),
      });
      const inserted: Array<Record<string, unknown>> = [];
      const updateSets: Array<Record<string, unknown>> = [];

      const tx = {
        select: vi.fn(() => ({
          from: vi.fn(() => ({
            where: vi.fn(() => ({
              for: vi.fn(async () => [state]),
            })),
          })),
        })),
        insert: vi.fn(() => ({
          values: vi.fn((values: Record<string, unknown>) => {
            inserted.push(values);
            return { onConflictDoNothing: vi.fn(async () => undefined) };
          }),
        })),
        update: vi.fn(() => ({
          set: vi.fn((values: Record<string, unknown>) => {
            updateSets.push(values);
            return {
              where: vi.fn(() => ({
                returning: vi.fn(async () => {
                  state = { ...state, ...(values as Partial<ProviderConnection>) };
                  return [state];
                }),
              })),
            };
          }),
        })),
      };
      const db = {
        query: {
          providerConnections: {
            findFirst: vi.fn(async () => state),
            findMany: vi.fn(async () => []),
          },
        },
        transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
      };
      const cipher = {
        decrypt: vi.fn(() => PLAINTEXT_KEY),
        encrypt: vi.fn(() => ENCRYPTED_KEY),
      };
      let resolveFetchA!: (value: {
        snapshotMicroUsd: number;
        rawUsage: string;
      }) => void;
      const deferredA = new Promise<{
        snapshotMicroUsd: number;
        rawUsage: string;
      }>((resolve) => {
        resolveFetchA = resolve;
      });
      const client = {
        getKeyUsage: vi
          .fn()
          .mockImplementationOnce(() => deferredA)
          .mockResolvedValueOnce({
            snapshotMicroUsd: 16_000_000,
            rawUsage: '16.000000',
          }),
      };
      const service = new ConnectionsService(
        db as never,
        cipher as never,
        client as never,
      );

      // Sync A starts at t1 and blocks on the OpenRouter fetch.
      vi.setSystemTime(new Date('2026-12-23T12:00:00.000Z'));
      const syncA = service.sync(USER_ID, CONNECTION_ID);
      await vi.advanceTimersByTimeAsync(0);
      expect(client.getKeyUsage).toHaveBeenCalledTimes(1);

      // Sync B starts later at t2 and commits snapshot 16.
      vi.setSystemTime(new Date('2026-12-23T12:00:10.000Z'));
      const resultB = await service.sync(USER_ID, CONNECTION_ID);
      expect(resultB.synced).toBe(true);
      expect(resultB.deltaMicroUsd).toBe(6_000_000);
      expect(inserted).toHaveLength(1);
      expect(updateSets).toHaveLength(1);
      expect(state.lastSnapshotUsage).toBe('16.000000');
      expect(state.lastSyncedAt?.toISOString()).toBe(
        '2026-12-23T12:00:10.000Z',
      );

      // Sync A resolves late with a snapshot that would regress 16 -> 14.
      resolveFetchA({ snapshotMicroUsd: 14_000_000, rawUsage: '14.000000' });
      const resultA = await syncA;

      expect(resultA.synced).toBe(false);
      expect(resultA.deltaMicroUsd).toBe(0);
      expect(resultA.connection.lastSnapshotUsageMicroUsd).toBe(16_000_000);
      expect(resultA.connection.lastSyncedAt).toBe(
        '2026-12-23T12:00:10.000Z',
      );
      expect(inserted).toHaveLength(1);
      expect(updateSets).toHaveLength(1);
      expect(state.lastSnapshotUsage).toBe('16.000000');
      expect(Logger.prototype.debug).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects an inactive connection', async () => {
    const row = makeRow({ isActive: false });
    const { service, client } = makeHarness({ findFirst: row, locked: row });
    await expect(service.sync(USER_ID, CONNECTION_ID)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(client.getKeyUsage).not.toHaveBeenCalled();
  });
});

describe('ConnectionsService.listActiveSyncTargets', () => {
  it('queries only active openrouter connections and maps id + userId', async () => {
    const { service, findMany } = makeHarness({
      findMany: [makeRow(), makeRow({ id: 'c2', userId: OTHER_USER_ID })],
    });
    const targets = await service.listActiveSyncTargets();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        columns: { id: true, userId: true },
        where: expect.anything(),
      }),
    );
    expect(targets).toEqual([
      { id: CONNECTION_ID, userId: USER_ID },
      { id: 'c2', userId: OTHER_USER_ID },
    ]);
  });
});

describe('ConnectionsService.remove', () => {
  it('throws 404 when nothing was deleted (missing or not owned)', async () => {
    const { service } = makeHarness({ deleted: [] });
    await expect(service.remove(USER_ID, CONNECTION_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('deletes an owned connection', async () => {
    const { service, deleteReturning } = makeHarness({ deleted: [{ id: CONNECTION_ID }] });
    await expect(service.remove(USER_ID, CONNECTION_ID)).resolves.toBeUndefined();
    expect(deleteReturning).toHaveBeenCalled();
  });
});

describe('buildDedupeHash', () => {
  it('is a deterministic sha256 of connectionId | occurredAt | amount', () => {
    const hash = buildDedupeHash(CONNECTION_ID, '2026-12-23T12:00:00.000Z', '2.500000');
    expect(hash).toBe(
      createHash('sha256')
        .update(`${CONNECTION_ID}|2026-12-23T12:00:00.000Z|2.500000`)
        .digest('hex'),
    );
    expect(hash).toHaveLength(64);
  });
});
