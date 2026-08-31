import { InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sign } from '@telegram-apps/init-data-node';
import { describe, expect, it, vi } from 'vitest';
import type { User } from '../../db/schema.js';
import { TelegramService } from './telegram.service.js';

const BOT_TOKEN = '123456:ABC-DEF-test-token-for-specs';
const TG_ID = 987_654_321;
const TG_USER_ID = '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f';

function makeDbRow(overrides: Partial<User> = {}): User {
  return {
    id: TG_USER_ID,
    email: null,
    passwordHash: null,
    telegramUserId: TG_ID,
    telegramChatId: null,
    currency: 'usd',
    timezone: 'UTC',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeDb(findFirstResult: unknown) {
  const returning = vi.fn(async () => [makeDbRow()]);
  const values = vi.fn((arg: Record<string, unknown>) => ({ returning, arg }));
  const insert = vi.fn(() => ({ values }));
  const db = {
    query: { users: { findFirst: vi.fn(async () => findFirstResult) } },
    insert,
  };
  return { db, insert, values, returning };
}

function makeConfig(botToken: string): ConfigService {
  return {
    getOrThrow: (key: string) => {
      if (key !== 'TELEGRAM_BOT_TOKEN') throw new Error(`unexpected key: ${key}`);
      return botToken;
    },
  } as unknown as ConfigService;
}

function makeService(findFirstResult: unknown, botToken = BOT_TOKEN) {
  const { db, values } = makeDb(findFirstResult);
  const service = new TelegramService(db as never, makeConfig(botToken));
  return { service, values };
}

function signedInitData(authDate: Date = new Date()): string {
  return sign({ user: { id: TG_ID, first_name: 'Dev' } }, BOT_TOKEN, authDate);
}

describe('TelegramService.authenticate', () => {
  it('creates a telegram-only user for valid initData', async () => {
    const { service, values } = makeService(undefined);
    const user = await service.authenticate(signedInitData());
    expect(values.mock.calls[0]?.[0]).toMatchObject({ telegramUserId: TG_ID });
    expect(user.id).toBe(TG_USER_ID);
    expect(user.email).toBeNull();
    expect(user.currency).toBe('usd');
    expect(user.timezone).toBe('UTC');
  });

  it('returns the existing linked user without inserting again', async () => {
    const { service, values } = makeService(makeDbRow());
    const user = await service.authenticate(signedInitData());
    expect(values).not.toHaveBeenCalled();
    expect(user.id).toBe(TG_USER_ID);
  });

  it('rejects a tampered signature', async () => {
    const { service } = makeService(undefined);
    const tampered = signedInitData().replace(/hash=[^&]+/, 'hash=deadbeef');
    await expect(service.authenticate(tampered)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects initData that carries no user', async () => {
    const { service } = makeService(undefined);
    const noUser = sign({}, BOT_TOKEN, new Date());
    await expect(service.authenticate(noUser)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects expired initData (auth_date older than 1 day)', async () => {
    const { service } = makeService(undefined);
    const stale = signedInitData(new Date(Date.now() - 2 * 86_400_000));
    await expect(service.authenticate(stale)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('fails loudly (500) when TELEGRAM_BOT_TOKEN is configured empty', async () => {
    const { service } = makeService(undefined, '');
    await expect(service.authenticate(signedInitData())).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });

  it('recovers when a concurrent auth wins the upsert (unique violation)', async () => {
    const winner = makeDbRow();
    const findFirstResults: unknown[] = [undefined, winner];
    const db = {
      query: { users: { findFirst: vi.fn(async () => findFirstResults.shift()) } },
      insert: vi.fn(() => {
        throw new Error('unique constraint violation: users_telegram_user_id_unique');
      }),
    };
    const service = new TelegramService(db as never, makeConfig(BOT_TOKEN));
    const user = await service.authenticate(signedInitData());
    expect(user.id).toBe(TG_USER_ID);
  });

  it('maps an unrecoverable insert failure to a 500', async () => {
    const db = {
      query: { users: { findFirst: vi.fn(async () => undefined) } },
      insert: vi.fn(() => {
        throw new Error('connection refused');
      }),
    };
    const service = new TelegramService(db as never, makeConfig(BOT_TOKEN));
    await expect(service.authenticate(signedInitData())).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });
});
