import { describe, expect, it } from 'vitest';
import {
  authResponseSchema,
  authUserSchema,
  loginSchema,
  registerSchema,
} from './dto.js';

const UUID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';

describe('registerSchema', () => {
  it('accepts a valid email and password', () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'longenough1',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an invalid email', () => {
    const result = registerSchema.safeParse({
      email: 'not-an-email',
      password: 'longenough1',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a password shorter than 8 characters', () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'short',
    });
    expect(result.success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('accepts email with a non-empty password', () => {
    const result = loginSchema.safeParse({
      email: 'user@example.com',
      password: 'x',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an empty password', () => {
    const result = loginSchema.safeParse({
      email: 'user@example.com',
      password: '',
    });
    expect(result.success).toBe(false);
  });
});

describe('authUserSchema', () => {
  it('accepts a web user', () => {
    const result = authUserSchema.safeParse({
      id: UUID,
      email: 'user@example.com',
      currency: 'usd',
      timezone: 'UTC',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a telegram-only user with null email', () => {
    const result = authUserSchema.safeParse({
      id: UUID,
      email: null,
      currency: 'usd',
      timezone: 'UTC',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a non-uuid id', () => {
    const result = authUserSchema.safeParse({
      id: 'abc',
      email: null,
      currency: 'usd',
      timezone: 'UTC',
    });
    expect(result.success).toBe(false);
  });
});

describe('authResponseSchema', () => {
  const user = {
    id: UUID,
    email: 'user@example.com',
    currency: 'usd',
    timezone: 'UTC',
  };

  it('accepts a user plus token', () => {
    const result = authResponseSchema.safeParse({ user, token: 'jwt-value' });
    expect(result.success).toBe(true);
  });

  it('requires the token', () => {
    const result = authResponseSchema.safeParse({ user });
    expect(result.success).toBe(false);
  });
});
