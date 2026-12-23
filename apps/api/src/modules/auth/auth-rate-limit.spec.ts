import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  ThrottlerGuard,
  ThrottlerModule,
  ThrottlerStorageService,
  type ThrottlerModuleOptions,
  type ThrottlerOptions,
} from '@nestjs/throttler';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { buildThrottlerOptions, RATE_LIMIT_DEFAULTS } from '../../config/throttler.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';

const EMAIL = ['dev', 'example.com'].join('@');
const SESSION_USER = {
  id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
  email: EMAIL,
  currency: 'usd',
  timezone: 'UTC',
};

function throttlersOf(options: ThrottlerModuleOptions): ThrottlerOptions[] {
  if (Array.isArray(options)) {
    throw new Error('expected object-form throttler options');
  }
  return options.throttlers;
}

async function createApp(configValues: Record<string, unknown>) {
  const authService = {
    register: vi.fn(async () => SESSION_USER),
    validateUser: vi.fn(async () => SESSION_USER),
    signSession: vi.fn(async () => 'signed-token-value'),
    findById: vi.fn(async () => SESSION_USER),
  };
  const config = new ConfigService(configValues);
  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(
        buildThrottlerOptions(config, new ThrottlerStorageService()),
      ),
    ],
    controllers: [AuthController],
    providers: [
      { provide: AuthService, useValue: authService },
      { provide: JwtService, useValue: new JwtService({ secret: 'test-secret' }) },
      { provide: ConfigService, useValue: config },
      { provide: APP_GUARD, useClass: ThrottlerGuard },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return { app, server: app.getHttpServer() };
}

describe('rate limiting on auth endpoints', () => {
  it('applies sane defaults and configurable env limits', () => {
    const storage = new ThrottlerStorageService();
    const defaults = buildThrottlerOptions(new ConfigService({}), storage);
    const byName = Object.fromEntries(
      throttlersOf(defaults).map((t) => [t.name, t]),
    );
    expect(byName['default']?.limit).toBe(RATE_LIMIT_DEFAULTS.globalMax);
    expect(byName['login']?.limit).toBe(RATE_LIMIT_DEFAULTS.loginMax);
    expect(byName['register']?.limit).toBe(RATE_LIMIT_DEFAULTS.registerMax);
    expect(byName['telegram-auth']?.limit).toBe(
      RATE_LIMIT_DEFAULTS.telegramAuthMax,
    );

    const custom = buildThrottlerOptions(
      new ConfigService({
        RATE_LIMIT_TTL_MS: '1000',
        RATE_LIMIT_GLOBAL_MAX: '50',
        RATE_LIMIT_LOGIN_MAX: '2',
        RATE_LIMIT_REGISTER_MAX: '3',
        RATE_LIMIT_TELEGRAM_AUTH_MAX: '4',
      }),
      storage,
    );
    const customByName = Object.fromEntries(
      throttlersOf(custom).map((t) => [t.name, t]),
    );
    expect(customByName['login']).toMatchObject({ limit: 2, ttl: 1000 });
    expect(customByName['register']).toMatchObject({ limit: 3, ttl: 1000 });
    expect(customByName['telegram-auth']).toMatchObject({ limit: 4, ttl: 1000 });
    expect(customByName['default']).toMatchObject({ limit: 50, ttl: 1000 });
  });

  it('returns 429 on POST /auth/login after the configured attempt limit', async () => {
    const { app, server } = await createApp({
      RATE_LIMIT_LOGIN_MAX: '2',
      RATE_LIMIT_TTL_MS: '60000',
    });
    try {
      const body = { email: EMAIL, password: 'wrong' };
      // Handler returns mock success; what matters is the 3rd request is blocked.
      await request(server).post('/auth/login').send(body).expect(200);
      await request(server).post('/auth/login').send(body).expect(200);
      await request(server).post('/auth/login').send(body).expect(429);
      // A different route keeps its own register budget.
      await request(server)
        .post('/auth/register')
        .send({ email: EMAIL, password: 'longenough1' })
        .expect(201);
    } finally {
      await app.close();
    }
  });

  it('returns 429 on POST /auth/register after the configured limit', async () => {
    const { app, server } = await createApp({
      RATE_LIMIT_REGISTER_MAX: '1',
      RATE_LIMIT_LOGIN_MAX: '5',
    });
    try {
      const body = { email: EMAIL, password: 'longenough1' };
      await request(server).post('/auth/register').send(body).expect(201);
      await request(server).post('/auth/register').send(body).expect(429);
    } finally {
      await app.close();
    }
  });
});
