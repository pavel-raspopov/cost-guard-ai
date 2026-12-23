import type { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';
import type { ThrottlerModuleOptions, ThrottlerStorage } from '@nestjs/throttler';
import { AuthController } from '../modules/auth/auth.controller.js';
import { TelegramController } from '../modules/telegram/telegram.controller.js';

export const RATE_LIMIT_DEFAULTS = {
  ttlMs: 60_000,
  globalMax: 120,
  loginMax: 5,
  registerMax: 10,
  telegramAuthMax: 10,
} as const;

export interface RateLimitSettings {
  ttlMs: number;
  globalMax: number;
  loginMax: number;
  registerMax: number;
  telegramAuthMax: number;
}

function readPositiveInt(config: ConfigService, key: string, fallback: number): number {
  const raw = config.get<string | number>(key);
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export function readRateLimitSettings(config: ConfigService): RateLimitSettings {
  return {
    ttlMs: readPositiveInt(config, 'RATE_LIMIT_TTL_MS', RATE_LIMIT_DEFAULTS.ttlMs),
    globalMax: readPositiveInt(
      config,
      'RATE_LIMIT_GLOBAL_MAX',
      RATE_LIMIT_DEFAULTS.globalMax,
    ),
    loginMax: readPositiveInt(config, 'RATE_LIMIT_LOGIN_MAX', RATE_LIMIT_DEFAULTS.loginMax),
    registerMax: readPositiveInt(
      config,
      'RATE_LIMIT_REGISTER_MAX',
      RATE_LIMIT_DEFAULTS.registerMax,
    ),
    telegramAuthMax: readPositiveInt(
      config,
      'RATE_LIMIT_TELEGRAM_AUTH_MAX',
      RATE_LIMIT_DEFAULTS.telegramAuthMax,
    ),
  };
}

function isLogin(context: ExecutionContext): boolean {
  return (
    context.getClass() === AuthController &&
    context.getHandler() === AuthController.prototype.login
  );
}

function isRegister(context: ExecutionContext): boolean {
  return (
    context.getClass() === AuthController &&
    context.getHandler() === AuthController.prototype.register
  );
}

function isTelegramAuth(context: ExecutionContext): boolean {
  return (
    context.getClass() === TelegramController &&
    context.getHandler() === TelegramController.prototype.auth
  );
}

/**
 * Global default limiter + stricter per-route limits for credential/argon2
 * endpoints (login, register, Telegram initData auth). Limits come from env
 * (RATE_LIMIT_*) with sane defaults; tester can override via ConfigService.
 */
export function buildThrottlerOptions(
  config: ConfigService,
  storage: ThrottlerStorage,
): ThrottlerModuleOptions {
  const limits = readRateLimitSettings(config);
  return {
    storage,
    throttlers: [
      { name: 'default', ttl: limits.ttlMs, limit: limits.globalMax },
      {
        name: 'login',
        ttl: limits.ttlMs,
        limit: limits.loginMax,
        skipIf: (context) => !isLogin(context),
      },
      {
        name: 'register',
        ttl: limits.ttlMs,
        limit: limits.registerMax,
        skipIf: (context) => !isRegister(context),
      },
      {
        name: 'telegram-auth',
        ttl: limits.ttlMs,
        limit: limits.telegramAuthMax,
        skipIf: (context) => !isTelegramAuth(context),
      },
    ],
  };
}
