import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Redis } from 'ioredis';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { validateEnv } from './config/env.js';
import { buildThrottlerOptions } from './config/throttler.js';
import { OriginGuard } from './common/guards/origin.guard.js';
import { REDIS_CLIENT } from './common/redis/redis.constants.js';
import { RedisModule } from './common/redis/redis.module.js';
import { RedisThrottlerStorage } from './common/redis/redis-throttler.storage.js';
import { AlertsModule } from './modules/alerts/alerts.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BudgetsModule } from './modules/budgets/budgets.module.js';
import { ConnectionsModule } from './modules/connections/connections.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module.js';
import { TelegramModule } from './modules/telegram/telegram.module.js';
import { UsageModule } from './modules/usage/usage.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    RedisModule,
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [ConfigService, REDIS_CLIENT],
      useFactory: (config: ConfigService, redis: Redis) =>
        buildThrottlerOptions(config, new RedisThrottlerStorage(redis)),
    }),
    AuthModule,
    ConnectionsModule,
    JobsModule,
    TelegramModule,
    UsageModule,
    SubscriptionsModule,
    BudgetsModule,
    AlertsModule,
  ],

  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
