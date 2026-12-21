import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import {
  sessionCookieClearOptions,
  sessionCookieOptions,
} from './session-cookie.js';

describe('sessionCookieOptions', () => {
  it('is httpOnly + SameSite=Lax and not Secure in development', () => {
    const options = sessionCookieOptions(
      new ConfigService({ NODE_ENV: 'development', JWT_EXPIRES_IN: '7d' }),
    );
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe('lax');
    expect(options.path).toBe('/');
    expect(options.secure).toBe(false);
    expect(options.maxAge).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('sets secure: true in production', () => {
    const options = sessionCookieOptions(
      new ConfigService({ NODE_ENV: 'production', JWT_EXPIRES_IN: '1h' }),
    );
    expect(options.secure).toBe(true);
    expect(options.maxAge).toBe(60 * 60 * 1000);
  });

  it('clear options match cookie attributes without maxAge', () => {
    const clear = sessionCookieClearOptions(
      new ConfigService({ NODE_ENV: 'production', JWT_EXPIRES_IN: '7d' }),
    );
    expect(clear).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: true,
    });
    expect(clear.maxAge).toBeUndefined();
  });
});
