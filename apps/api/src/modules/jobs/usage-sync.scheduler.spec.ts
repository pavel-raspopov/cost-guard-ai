import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import {
  USAGE_SYNC_FANOUT_JOB,
  USAGE_SYNC_JOB_OPTIONS,
  USAGE_SYNC_SCHEDULER_ID,
  USAGE_SYNC_STARTUP_TIMEOUT_MS,
} from './jobs.constants.js';
import { UsageSyncScheduler } from './usage-sync.scheduler.js';

describe('UsageSyncScheduler', () => {
  it('upserts the idempotent job scheduler with configured cron pattern and retry opts', async () => {
    const queue = { upsertJobScheduler: vi.fn(async () => undefined) };
    const config = new ConfigService({ USAGE_SYNC_CRON: '0 * * * *' });
    const scheduler = new UsageSyncScheduler(queue as never, config);
    await scheduler.onApplicationBootstrap();
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      USAGE_SYNC_SCHEDULER_ID,
      { pattern: '0 * * * *' },
      {
        name: USAGE_SYNC_FANOUT_JOB,
        data: {},
        opts: USAGE_SYNC_JOB_OPTIONS,
      },
    );
  });

  it('fails fast with a clear error when scheduler registration times out', async () => {
    vi.useFakeTimers();
    try {
      const queue = {
        upsertJobScheduler: vi.fn(() => new Promise(() => undefined)),
      };
      const config = new ConfigService({ USAGE_SYNC_CRON: '0 * * * *' });
      const scheduler = new UsageSyncScheduler(queue as never, config);
      const bootstrap = scheduler.onApplicationBootstrap();
      const captured = bootstrap.catch((err: unknown) => err);
      await vi.advanceTimersByTimeAsync(USAGE_SYNC_STARTUP_TIMEOUT_MS);
      const err = await captured;
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toBe(
        'Timed out registering usage-sync job scheduler — is Redis available?',
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
