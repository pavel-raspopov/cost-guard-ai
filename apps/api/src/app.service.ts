import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from './common/redis/redis.constants.js';
import { DB } from './db/db.module.js';
import type { Db } from './db/client.js';

export interface AppInfo {
  name: string;
  version: string;
  description: string;
}

export interface HealthStatus {
  status: 'ok' | 'error';
  database: 'up' | 'down';
  redis: 'up' | 'down';
  uptimeSeconds: number;
  timestamp: string;
}

export const REDIS_PING_TIMEOUT_MS = 2_000;

@Injectable()
export class AppService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private async pingRedis(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        Promise.resolve(this.redis.ping()),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new Error(
                  `Redis ping timed out after ${REDIS_PING_TIMEOUT_MS}ms`,
                ),
              ),
            REDIS_PING_TIMEOUT_MS,
          );
          timer.unref?.();
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  getInfo(): AppInfo {
    return {
      name: 'costguard-api',
      version: '0.1.0',
      description:
        'CostGuard AI — NestJS API (auth, usage sync, budgets, alerts, telegram)',
    };
  }

  /** Readiness probe: verifies database + Redis; 503 when either is down. */
  async getHealth(): Promise<HealthStatus> {
    const uptimeSeconds = Math.round(process.uptime());
    const timestamp = new Date().toISOString();
    let database: 'up' | 'down' = 'up';
    let redis: 'up' | 'down' = 'up';
    try {
      await this.db.execute(sql`select 1`);
    } catch {
      database = 'down';
    }
    try {
      await this.pingRedis();
    } catch {
      redis = 'down';
    }
    if (database === 'down' || redis === 'down') {
      throw new ServiceUnavailableException({
        status: 'error',
        database,
        redis,
        uptimeSeconds,
        timestamp,
      });
    }
    return { status: 'ok', database: 'up', redis: 'up', uptimeSeconds, timestamp };
  }
}
