import {
  BadRequestException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { UnrecoverableError } from 'bullmq';
import type { Job, Queue } from 'bullmq';
import { z } from 'zod';
import { RedisLockService } from '../../common/redis/redis-lock.service.js';
import { ConnectionsService } from '../connections/connections.service.js';
import {
  USAGE_SYNC_CONNECTION_JOB,
  USAGE_SYNC_FANOUT_JOB,
  USAGE_SYNC_JOB_OPTIONS,
  USAGE_SYNC_LOCK_TTL_MS,
  USAGE_SYNC_QUEUE,
} from './jobs.constants.js';

export interface UsageSyncJobData {
  connectionId: string;
  userId: string;
}

const usageSyncJobDataSchema = z.object({
  connectionId: z.string().uuid(),
  userId: z.string().uuid(),
});

@Processor(USAGE_SYNC_QUEUE)
export class UsageSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(UsageSyncProcessor.name);

  constructor(
    @InjectQueue(USAGE_SYNC_QUEUE) private readonly queue: Queue<UsageSyncJobData>,
    private readonly connections: ConnectionsService,
    private readonly lock: RedisLockService,
  ) {
    super();
  }

  async process(job: Job<UsageSyncJobData>): Promise<unknown> {
    switch (job.name) {
      case USAGE_SYNC_FANOUT_JOB:
        return this.fanOut();
      case USAGE_SYNC_CONNECTION_JOB: {
        const parsed = usageSyncJobDataSchema.safeParse(job.data);
        if (!parsed.success) {
          throw new UnrecoverableError('Invalid usage-sync job payload');
        }
        return this.syncConnection(parsed.data);
      }
      default:
        throw new UnrecoverableError(`Unknown usage-sync job "${job.name}"`);
    }
  }

  private async fanOut(): Promise<{ enqueued: number }> {
    const targets = await this.connections.listActiveSyncTargets();
    for (const target of targets) {
      await this.queue.add(
        USAGE_SYNC_CONNECTION_JOB,
        { connectionId: target.id, userId: target.userId },
        USAGE_SYNC_JOB_OPTIONS,
      );
    }
    this.logger.log(`Usage sync fan-out enqueued ${targets.length} connection job(s)`);
    return { enqueued: targets.length };
  }

  private async syncConnection(
    data: UsageSyncJobData,
  ): Promise<{ synced: boolean; deltaMicroUsd: number } | { skipped: 'locked' }> {
    const lockKey = `usage-sync:${data.connectionId}`;
    const token = await this.lock.acquire(lockKey, USAGE_SYNC_LOCK_TTL_MS);
    if (!token) {
      this.logger.log(`Usage sync skipped for connection ${data.connectionId}: lock held`);
      return { skipped: 'locked' };
    }
    try {
      const result = await this.connections.sync(data.userId, data.connectionId);
      this.logger.log(
        `Usage sync connection ${data.connectionId}: synced=${result.synced} deltaMicroUsd=${result.deltaMicroUsd}`,
      );
      return { synced: result.synced, deltaMicroUsd: result.deltaMicroUsd };
    } catch (err) {
      if (
        err instanceof NotFoundException ||
        err instanceof BadRequestException ||
        err instanceof UnprocessableEntityException
      ) {
        throw new UnrecoverableError(err.message);
      }
      throw err;
    } finally {
      await this.lock.release(lockKey, token).catch((err: unknown) => {
        this.logger.warn(
          `Failed to release usage-sync lock for ${data.connectionId}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      });
    }
  }
}
