import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import {
  BULLMQ_REDIS_CLIENT,
  REDIS_CLIENT,
} from './redis.constants.js';
import { RedisLockService } from './redis-lock.service.js';

/**
 * Compact error detail for logs — never includes connection URL/credentials.
 * AggregateError (e.g. multi-address connect failures) can have an empty
 * message, so fall back to `code` then `name`.
 */
export function describeRedisError(err: unknown): string {
  if (err && typeof err === 'object') {
    const detail = err as Partial<NodeJS.ErrnoException>;
    return detail.message || detail.code || detail.name || 'unknown error';
  }
  return String(err);
}

@Injectable()
export class RedisShutdownService implements OnApplicationShutdown {
  constructor(
    @Inject(REDIS_CLIENT) private readonly client: Redis,
    @Inject(BULLMQ_REDIS_CLIENT) private readonly bullmqClient: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    // Close both owned connections independently so a failure on one still
    // closes the other.
    await Promise.allSettled([
      this.closeClient(this.client),
      this.closeClient(this.bullmqClient),
    ]);
  }

  private async closeClient(client: Redis): Promise<void> {
    if (client.status === 'end') return;
    try {
      await client.quit();
    } catch {
      client.disconnect();
    }
  }
}

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Redis => {
        const logger = new Logger('Redis');
        const client = new Redis(config.getOrThrow<string>('REDIS_URL'), {
          maxRetriesPerRequest: 1,
          connectTimeout: 2_000,
          commandTimeout: 2_000,
          enableOfflineQueue: false,
        });
        client.on('error', (err: Error) =>
          logger.warn(`Redis connection error: ${describeRedisError(err)}`),
        );
        return client;
      },
    },
    {
      provide: BULLMQ_REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Redis => {
        const logger = new Logger('BullMQ Redis');
        const client = new Redis(config.getOrThrow<string>('REDIS_URL'), {
          maxRetriesPerRequest: null,
          connectTimeout: 3_000,
        });
        client.on('error', (err: Error) =>
          logger.warn(
            `BullMQ Redis connection error: ${describeRedisError(err)}`,
          ),
        );
        return client;
      },
    },
    RedisShutdownService,
    RedisLockService,
  ],
  exports: [REDIS_CLIENT, BULLMQ_REDIS_CLIENT, RedisLockService],
})
export class RedisModule {}
