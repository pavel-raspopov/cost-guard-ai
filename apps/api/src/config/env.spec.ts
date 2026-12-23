import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import {
  isRegistrationEnabled,
  parseTrustProxy,
  resolveEncryptionKey,
  validateEnv,
} from './env.js';

const VALID_ENV = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://costguard:costguard@localhost:5433/costguard',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'a'.repeat(48),
  JWT_EXPIRES_IN: '7d',
  PUBLIC_WEB_URL: 'http://localhost:4200',
  TELEGRAM_BOT_TOKEN: '123456:ABC-DEF-test-token',
};

describe('validateEnv', () => {
  it('accepts a valid environment and applies defaults', () => {
    const env = validateEnv(VALID_ENV);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.JWT_EXPIRES_IN).toBe('7d');
    expect(env.RATE_LIMIT_TTL_MS).toBe(60_000);
    expect(env.RATE_LIMIT_LOGIN_MAX).toBe(5);
    expect(env.OPENROUTER_API_KEY).toBeUndefined();
  });

  it('fails fast listing every missing variable', () => {
    expect(() => validateEnv({ NODE_ENV: 'development' })).toThrow(
      /Invalid environment configuration/,
    );
    try {
      validateEnv({ NODE_ENV: 'development' });
    } catch (err) {
      const message = (err as Error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('JWT_SECRET');
      expect(message).toContain('PUBLIC_WEB_URL');
      expect(message).toContain('TELEGRAM_BOT_TOKEN');
    }
  });

  it('rejects an empty TELEGRAM_BOT_TOKEN', () => {
    expect(() =>
      validateEnv({ ...VALID_ENV, TELEGRAM_BOT_TOKEN: '   ' }),
    ).toThrow(/TELEGRAM_BOT_TOKEN/);
  });

  it('rejects a short JWT_SECRET', () => {
    expect(() =>
      validateEnv({ ...VALID_ENV, JWT_SECRET: 'too-short' }),
    ).toThrow(/at least 32 characters/);
  });

  it('rejects a malformed JWT_EXPIRES_IN', () => {
    expect(() => validateEnv({ ...VALID_ENV, JWT_EXPIRES_IN: 'banana' })).toThrow(
      /JWT_EXPIRES_IN/,
    );
    expect(() => validateEnv({ ...VALID_ENV, JWT_EXPIRES_IN: '0d' })).toThrow(
      /JWT_EXPIRES_IN/,
    );
  });

  it('rejects the change-me placeholder JWT_SECRET', () => {
    expect(() =>
      validateEnv({
        ...VALID_ENV,
        JWT_SECRET: 'change-me-to-a-long-random-hex-string-123456',
      }),
    ).toThrow(/change-me placeholder/);
  });

  it('rejects an invalid NODE_ENV / URL / boolean flag', () => {
    expect(() => validateEnv({ ...VALID_ENV, NODE_ENV: 'staging' })).toThrow(
      /NODE_ENV/,
    );
    expect(() =>
      validateEnv({ ...VALID_ENV, PUBLIC_WEB_URL: 'not-a-url' }),
    ).toThrow(/PUBLIC_WEB_URL/);
    expect(() =>
      validateEnv({ ...VALID_ENV, REGISTRATION_ENABLED: 'maybe' }),
    ).toThrow(/REGISTRATION_ENABLED/);
  });

  it('accepts a missing ENCRYPTION_KEY in dev/test (derived from JWT_SECRET)', () => {
    const env = validateEnv(VALID_ENV);
    expect(env.ENCRYPTION_KEY).toBeUndefined();
    expect(validateEnv({ ...VALID_ENV, NODE_ENV: 'test' }).ENCRYPTION_KEY).toBeUndefined();
  });

  it('accepts a 64-hex ENCRYPTION_KEY and rejects malformed ones', () => {
    const key = 'ab'.repeat(32);
    expect(validateEnv({ ...VALID_ENV, ENCRYPTION_KEY: key }).ENCRYPTION_KEY).toBe(key);
    expect(() => validateEnv({ ...VALID_ENV, ENCRYPTION_KEY: 'not-hex' })).toThrow(
      /ENCRYPTION_KEY/,
    );
    expect(() => validateEnv({ ...VALID_ENV, ENCRYPTION_KEY: 'ab'.repeat(31) })).toThrow(
      /ENCRYPTION_KEY/,
    );
  });

  it('requires a redis:// or rediss:// REDIS_URL', () => {
    expect(() => validateEnv({ ...VALID_ENV, REDIS_URL: undefined })).toThrow(/REDIS_URL/);
    expect(() => validateEnv({ ...VALID_ENV, REDIS_URL: 'http://localhost:6379' })).toThrow(
      /REDIS_URL/,
    );
    expect(() => validateEnv({ ...VALID_ENV, REDIS_URL: 'not-a-url' })).toThrow(/REDIS_URL/);
    expect(validateEnv({ ...VALID_ENV, REDIS_URL: 'rediss://redis.example:6380' }).REDIS_URL).toBe(
      'rediss://redis.example:6380',
    );
  });

  it('defaults USAGE_SYNC_CRON to hourly and accepts overrides', () => {
    expect(validateEnv(VALID_ENV).USAGE_SYNC_CRON).toBe('0 * * * *');
    expect(validateEnv({ ...VALID_ENV, USAGE_SYNC_CRON: '' }).USAGE_SYNC_CRON).toBe(
      '0 * * * *',
    );
    expect(validateEnv({ ...VALID_ENV, USAGE_SYNC_CRON: '*/5 * * * *' }).USAGE_SYNC_CRON).toBe(
      '*/5 * * * *',
    );
    expect(
      validateEnv({ ...VALID_ENV, USAGE_SYNC_CRON: '0 */5 * * * *' }).USAGE_SYNC_CRON,
    ).toBe('0 */5 * * * *');
  });

  it('rejects a malformed USAGE_SYNC_CRON pattern', () => {
    expect(() =>
      validateEnv({ ...VALID_ENV, USAGE_SYNC_CRON: 'not a cron' }),
    ).toThrow(/USAGE_SYNC_CRON/);
    expect(() =>
      validateEnv({ ...VALID_ENV, USAGE_SYNC_CRON: '* * * *' }),
    ).toThrow(/USAGE_SYNC_CRON/);
    expect(() =>
      validateEnv({ ...VALID_ENV, USAGE_SYNC_CRON: '* * * * * * *' }),
    ).toThrow(/USAGE_SYNC_CRON/);
  });

  it('requires ENCRYPTION_KEY in production', () => {
    expect(() => validateEnv({ ...VALID_ENV, NODE_ENV: 'production' })).toThrow(
      /ENCRYPTION_KEY/,
    );
    expect(() =>
      validateEnv({ ...VALID_ENV, NODE_ENV: 'production', ENCRYPTION_KEY: 'cd'.repeat(32) }),
    ).not.toThrow();
  });
});

describe('resolveEncryptionKey', () => {
  it('decodes an explicit 64-hex ENCRYPTION_KEY to 32 bytes', () => {
    const key = '01'.repeat(32);
    const resolved = resolveEncryptionKey({ NODE_ENV: 'production', ENCRYPTION_KEY: key });
    expect(resolved.length).toBe(32);
    expect(resolved[0]).toBe(1);
    expect(resolved[31]).toBe(1);
  });

  it('derives a deterministic dev key from JWT_SECRET when unset', () => {
    const a = resolveEncryptionKey({ NODE_ENV: 'development', JWT_SECRET: 'j'.repeat(40) });
    const b = resolveEncryptionKey({ NODE_ENV: 'test', JWT_SECRET: 'j'.repeat(40) });
    const c = resolveEncryptionKey({ NODE_ENV: 'development', JWT_SECRET: 'k'.repeat(40) });
    expect(a.length).toBe(32);
    expect(a.equals(b)).toBe(true);
    expect(a.equals(c)).toBe(false);
  });

  it('refuses to derive in production', () => {
    expect(() =>
      resolveEncryptionKey({ NODE_ENV: 'production', JWT_SECRET: 'j'.repeat(40) }),
    ).toThrow(/ENCRYPTION_KEY is required in production/);
  });
});

describe('isRegistrationEnabled', () => {
  it('defaults to true in dev/test and false in production', () => {
    expect(
      isRegistrationEnabled(new ConfigService({ NODE_ENV: 'development' })),
    ).toBe(true);
    expect(isRegistrationEnabled(new ConfigService({ NODE_ENV: 'test' }))).toBe(
      true,
    );
    expect(
      isRegistrationEnabled(new ConfigService({ NODE_ENV: 'production' })),
    ).toBe(false);
  });

  it('honours explicit REGISTRATION_ENABLED overrides', () => {
    expect(
      isRegistrationEnabled(
        new ConfigService({ NODE_ENV: 'production', REGISTRATION_ENABLED: 'true' }),
      ),
    ).toBe(true);
    expect(
      isRegistrationEnabled(
        new ConfigService({ NODE_ENV: 'development', REGISTRATION_ENABLED: 'false' }),
      ),
    ).toBe(false);
  });
});

describe('parseTrustProxy', () => {
  it('defaults to 1 in production and false in dev', () => {
    expect(parseTrustProxy(undefined, 'production')).toBe(1);
    expect(parseTrustProxy(undefined, 'development')).toBe(false);
    expect(parseTrustProxy('', 'test')).toBe(false);
  });

  it('parses explicit values', () => {
    expect(parseTrustProxy('false', 'production')).toBe(false);
    expect(parseTrustProxy('0', 'production')).toBe(false);
    expect(parseTrustProxy('true', 'development')).toBe(1);
    expect(parseTrustProxy('2', 'production')).toBe(2);
    expect(parseTrustProxy('loopback', 'production')).toBe('loopback');
  });
});
