import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import {
  USAGE_SYNC_CONNECTION_JOB,
  USAGE_SYNC_FANOUT_JOB,
  USAGE_SYNC_JOB_OPTIONS,
} from './jobs.constants.js';
import { UsageSyncProcessor } from './usage-sync.processor.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const CONNECTION_ID = '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f';

function makeProcessor(
  overrides: {
    targets?: Array<{ id: string; userId: string }>;
    sync?: ReturnType<typeof vi.fn>;
    acquire?: ReturnType<typeof vi.fn>;
    release?: ReturnType<typeof vi.fn>;
  } = {},
) {
  const queue = { add: vi.fn(async () => ({ id: '1' })) };
  const connections = {
    listActiveSyncTargets: vi.fn(async () => overrides.targets ?? []),
    sync:
      overrides.sync ??
      vi.fn(async () => ({
        connection: {} as never,
        synced: true,
        deltaMicroUsd: 2_500_000,
      })),
  };
  const lock = {
    acquire: overrides.acquire ?? vi.fn(async () => 'lock-token'),
    release: overrides.release ?? vi.fn(async () => undefined),
  };
  const processor = new UsageSyncProcessor(queue as never, connections as never, lock as never);
  return { processor, queue, connections, lock };
}

describe('UsageSyncProcessor', () => {
  it('fan-out enqueues one sync-connection job per active target', async () => {
    const { processor, queue } = makeProcessor({
      targets: [{ id: 'c1', userId: 'u1' }, { id: 'c2', userId: 'u2' }],
    });
    const result = await processor.process({ name: USAGE_SYNC_FANOUT_JOB } as never);
    expect(result).toEqual({ enqueued: 2 });
    expect(queue.add).toHaveBeenNthCalledWith(
      1, USAGE_SYNC_CONNECTION_JOB, { connectionId: 'c1', userId: 'u1' }, USAGE_SYNC_JOB_OPTIONS,
    );
    expect(queue.add).toHaveBeenNthCalledWith(
      2, USAGE_SYNC_CONNECTION_JOB, { connectionId: 'c2', userId: 'u2' }, USAGE_SYNC_JOB_OPTIONS,
    );
  });

  it('syncs under lock and releases it', async () => {
    const { processor, connections, lock } = makeProcessor();
    const result = await processor.process({
      name: USAGE_SYNC_CONNECTION_JOB,
      data: { connectionId: CONNECTION_ID, userId: USER_ID },
    } as never);
    expect(lock.acquire).toHaveBeenCalledWith(`usage-sync:${CONNECTION_ID}`, 60_000);
    expect(connections.sync).toHaveBeenCalledWith(USER_ID, CONNECTION_ID);
    expect(lock.release).toHaveBeenCalledWith(`usage-sync:${CONNECTION_ID}`, 'lock-token');
    expect(result).toEqual({ synced: true, deltaMicroUsd: 2_500_000 });
  });

  it('skips when lock is held', async () => {
    const { processor, connections, lock } = makeProcessor({ acquire: vi.fn(async () => null) });
    const result = await processor.process({
      name: USAGE_SYNC_CONNECTION_JOB,
      data: { connectionId: CONNECTION_ID, userId: USER_ID },
    } as never);
    expect(result).toEqual({ skipped: 'locked' });
    expect(connections.sync).not.toHaveBeenCalled();
    expect(lock.release).not.toHaveBeenCalled();
  });

  it('rethrows transient error for BullMQ retry and releases lock', async () => {
    const error = new ServiceUnavailableException('Could not reach OpenRouter');
    const { processor, lock } = makeProcessor({ sync: vi.fn(async () => Promise.reject(error)) });
    await expect(
      processor.process({
        name: USAGE_SYNC_CONNECTION_JOB,
        data: { connectionId: CONNECTION_ID, userId: USER_ID },
      } as never),
    ).rejects.toBe(error);
    expect(lock.release).toHaveBeenCalled();
  });

  it('turns permanent not-found into UnrecoverableError and releases lock', async () => {
    const error = new NotFoundException('Connection not found');
    const { processor, lock } = makeProcessor({ sync: vi.fn(async () => Promise.reject(error)) });
    await expect(
      processor.process({
        name: USAGE_SYNC_CONNECTION_JOB,
        data: { connectionId: CONNECTION_ID, userId: USER_ID },
      } as never),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(lock.release).toHaveBeenCalled();
  });

  it('turns permanent bad-request into UnrecoverableError and releases lock', async () => {
    const error = new BadRequestException('Connection is inactive');
    const { processor, lock } = makeProcessor({ sync: vi.fn(async () => Promise.reject(error)) });
    await expect(
      processor.process({
        name: USAGE_SYNC_CONNECTION_JOB,
        data: { connectionId: CONNECTION_ID, userId: USER_ID },
      } as never),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(lock.release).toHaveBeenCalled();
  });

  it('turns permanent unprocessable-entity into UnrecoverableError and releases lock', async () => {
    const error = new UnprocessableEntityException('OpenRouter rejected the API key');
    const { processor, lock } = makeProcessor({ sync: vi.fn(async () => Promise.reject(error)) });
    await expect(
      processor.process({
        name: USAGE_SYNC_CONNECTION_JOB,
        data: { connectionId: CONNECTION_ID, userId: USER_ID },
      } as never),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(lock.release).toHaveBeenCalled();
  });

  it('still returns sync result when lock release fails', async () => {
    const { processor } = makeProcessor({
      release: vi.fn(async () => Promise.reject(new Error('redis down'))),
    });
    await expect(
      processor.process({
        name: USAGE_SYNC_CONNECTION_JOB,
        data: { connectionId: CONNECTION_ID, userId: USER_ID },
      } as never),
    ).resolves.toEqual({ synced: true, deltaMicroUsd: 2_500_000 });
  });

  it('rejects unknown job names as unrecoverable', async () => {
    const { processor } = makeProcessor();
    await expect(processor.process({ name: 'bogus' } as never)).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('rejects an invalid sync-connection payload before acquiring the lock', async () => {
    const { processor, connections, lock } = makeProcessor();
    const error = await processor
      .process({
        name: USAGE_SYNC_CONNECTION_JOB,
        data: { connectionId: 'not-a-uuid', userId: 'u1' },
      } as never)
      .then(
        () => null,
        (err: unknown) => err,
      );
    expect(error).toBeInstanceOf(UnrecoverableError);
    expect((error as Error).message).toBe('Invalid usage-sync job payload');
    expect(lock.acquire).not.toHaveBeenCalled();
    expect(connections.sync).not.toHaveBeenCalled();
    expect(lock.release).not.toHaveBeenCalled();
  });
});
