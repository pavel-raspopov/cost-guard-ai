import { Injectable } from '@nestjs/common';

export interface AppInfo {
  name: string;
  version: string;
  description: string;
}

export interface HealthStatus {
  status: 'ok';
  uptimeSeconds: number;
  timestamp: string;
}

@Injectable()
export class AppService {
  getInfo(): AppInfo {
    return {
      name: 'costguard-api',
      version: '0.1.0',
      description:
        'CostGuard AI — NestJS API (auth, usage sync, budgets, alerts, telegram)',
    };
  }

  getHealth(): HealthStatus {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
