import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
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
  uptimeSeconds: number;
  timestamp: string;
}

@Injectable()
export class AppService {
  constructor(@Inject(DB) private readonly db: Db) {}

  getInfo(): AppInfo {
    return {
      name: 'costguard-api',
      version: '0.1.0',
      description:
        'CostGuard AI — NestJS API (auth, usage sync, budgets, alerts, telegram)',
    };
  }

  /** Readiness probe: verifies the database answers SELECT 1; 503 when down. */
  async getHealth(): Promise<HealthStatus> {
    const uptimeSeconds = Math.round(process.uptime());
    const timestamp = new Date().toISOString();
    try {
      await this.db.execute(sql`select 1`);
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        uptimeSeconds,
        timestamp,
      });
    }
    return { status: 'ok', database: 'up', uptimeSeconds, timestamp };
  }
}
