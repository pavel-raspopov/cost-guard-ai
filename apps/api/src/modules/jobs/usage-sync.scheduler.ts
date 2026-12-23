import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  USAGE_SYNC_FANOUT_JOB,
  USAGE_SYNC_JOB_OPTIONS,
  USAGE_SYNC_QUEUE,
  USAGE_SYNC_SCHEDULER_ID,
  USAGE_SYNC_STARTUP_TIMEOUT_MS,
} from './jobs.constants.js';

@Injectable()
export class UsageSyncScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsageSyncScheduler.name);

  constructor(
    @InjectQueue(USAGE_SYNC_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const pattern = this.config.getOrThrow<string>('USAGE_SYNC_CRON');
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.queue.upsertJobScheduler(
          USAGE_SYNC_SCHEDULER_ID,
          { pattern },
          {
            name: USAGE_SYNC_FANOUT_JOB,
            data: {},
            opts: USAGE_SYNC_JOB_OPTIONS,
          },
        ),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new Error(
                  'Timed out registering usage-sync job scheduler — is Redis available?',
                ),
              ),
            USAGE_SYNC_STARTUP_TIMEOUT_MS,
          );
          timer.unref?.();
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    this.logger.log(`Usage sync scheduler registered (${pattern})`);
  }
}
