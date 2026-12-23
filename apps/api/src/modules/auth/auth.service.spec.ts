import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { User } from '../../db/schema.js';
import { AuthService } from './auth.service.js';

const JWT_SECRET = 'test-secret-for-specs';
const EMAIL = ['dev', 'example.com'].join('@');

function makeDbRow(overrides: Partial<User> = {}): User {
  return {
    id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
    email: EMAIL,
    passwordHash: null,
    telegramUserId: null,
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

function makeService(findFirstResult: unknown) {
  const { db, values } = makeDb(findFirstResult);
  const service = new AuthService(
    db as never,
    new JwtService({ secret: JWT_SECRET }),
  );
  return { service, values };
}

describe('AuthService.register', () => {
  it('hashes the password (argon2id) and returns the session user', async () => {
    const { service, values } = makeService(undefined);
    const user = await service.register({ email: EMAIL, password: 'longenough1' });
    const arg = values.mock.calls[0][0] as unknown as {
      email: string;
      passwordHash: string;
    };
    expect(arg.email).toBe(EMAIL);
    expect(arg.passwordHash).not.toBe('longenough1');
    const argon2 = await import('argon2');
    expect(await argon2.verify(arg.passwordHash, 'longenough1')).toBe(true);
    expect(user.email).toBe(EMAIL);
    expect(user.currency).toBe('usd');
  });

  it('throws ConflictException when the email is taken', async () => {
    const { service } = makeService(makeDbRow());
    await expect(
      service.register({ email: EMAIL, password: 'longenough1' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('maps a concurrent unique-violation to ConflictException', async () => {
    const returning = vi.fn(async () => {
      throw Object.assign(new Error('duplicate key'), { code: '23505' });
    });
    const db = {
      query: { users: { findFirst: vi.fn(async () => undefined) } },
      insert: vi.fn(() => ({ values: vi.fn(() => ({ returning })) })),
    };
    const service = new AuthService(db as never, new JwtService({ secret: JWT_SECRET }));
    await expect(
      service.register({ email: EMAIL, password: 'longenough1' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('normalizes email case and whitespace before lookup/insert', async () => {
    const { service, values } = makeService(undefined);
    await service.register({ email: `  ${EMAIL.toUpperCase()}  `, password: 'longenough1' });
    expect((values.mock.calls[0][0] as { email: string }).email).toBe(EMAIL);
  });
});

describe('AuthService.validateUser', () => {
  it('returns the session user for valid credentials', async () => {
    const argon2 = await import('argon2');
    const hash = await argon2.hash('correct-horse', { type: argon2.argon2id });
    const { service } = makeService(makeDbRow({ passwordHash: hash }));
    const user = await service.validateUser(EMAIL, 'correct-horse');
    expect(user.id).toBe('3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01');
  });

  it('throws UnauthorizedException for an unknown email', async () => {
    const { service } = makeService(undefined);
    await expect(
      service.validateUser(EMAIL, 'whatever'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws UnauthorizedException when the user has no password (telegram-only)', async () => {
    const { service } = makeService(makeDbRow({ passwordHash: null }));
    await expect(
      service.validateUser(EMAIL, 'whatever'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws UnauthorizedException for a wrong password', async () => {
    const argon2 = await import('argon2');
    const hash = await argon2.hash('correct-horse', { type: argon2.argon2id });
    const { service } = makeService(makeDbRow({ passwordHash: hash }));
    await expect(
      service.validateUser(EMAIL, 'wrong-password'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('AuthService.signSession', () => {
  it('signs a verifiable token with sub + email', async () => {
    const { service } = makeService(undefined);
    const token = await service.signSession({
      id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
      email: EMAIL,
      currency: 'usd',
      timezone: 'UTC',
    });
    const jwt = new JwtService({ secret: JWT_SECRET });
    const payload = await jwt.verifyAsync<{ sub: string; email: string }>(token);
    expect(payload.sub).toBe('3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01');
    expect(payload.email).toBe(EMAIL);
  });
});

describe('AuthService.findById', () => {
  it('returns the session user when found', async () => {
    const { service } = makeService(makeDbRow());
    const user = await service.findById('3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01');
    expect(user).not.toBeNull();
    expect(user?.timezone).toBe('UTC');
  });

  it('returns null when not found', async () => {
    const { service } = makeService(undefined);
    const user = await service.findById('nope');
    expect(user).toBeNull();
  });
});
