import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import type { Redis } from 'ioredis';
import { RedisModule } from '../../common/redis/redis.module.js';
import { BULLMQ_REDIS_CLIENT } from '../../common/redis/redis.constants.js';
import { ConnectionsModule } from '../connections/connections.module.js';
import { USAGE_SYNC_JOB_OPTIONS, USAGE_SYNC_QUEUE } from './jobs.constants.js';
import { UsageSyncProcessor } from './usage-sync.processor.js';
import { UsageSyncScheduler } from './usage-sync.scheduler.js';

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [RedisModule],
      inject: [BULLMQ_REDIS_CLIENT],
      useFactory: (bullmqRedis: Redis) => ({
        connection: bullmqRedis,
      }),
    }),
    BullModule.registerQueue({
      name: USAGE_SYNC_QUEUE,
      defaultJobOptions: USAGE_SYNC_JOB_OPTIONS,
    }),
    ConnectionsModule,
  ],
  providers: [UsageSyncScheduler, UsageSyncProcessor],
})
export class JobsModule {}
