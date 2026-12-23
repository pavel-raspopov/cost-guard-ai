import { describe, expect, it, vi } from 'vitest';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

describe('RedisThrottlerStorage', () => {
  it('increments with Lua keys and converts ms to seconds', async () => {
    const evalMock = vi.fn(async () => [3, 59_001, 0, 0]);
    const storage = new RedisThrottlerStorage({ eval: evalMock } as never);
    const record = await storage.increment('abc', 60_000, 5, 60_000, 'login');
    expect(evalMock).toHaveBeenCalledWith(
      expect.any(String),
      2,
      'costguard:throttle:login:abc:hits',
      'costguard:throttle:login:abc:block',
      '60000',
      '60000',
      '5',
    );
    expect(record).toEqual({
      totalHits: 3,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('returns blocked state and retry-after seconds', async () => {
    const storage = new RedisThrottlerStorage({
      eval: vi.fn(async () => [6, 42_000, 1, 30_001]),
    } as never);
    const record = await storage.increment('abc', 60_000, 5, 60_000, 'login');
    expect(record).toEqual({
      totalHits: 6,
      timeToExpire: 42,
      isBlocked: true,
      timeToBlockExpire: 31,
    });
  });

  it('throws on unexpected Redis response', async () => {
    const storage = new RedisThrottlerStorage({ eval: vi.fn(async () => 'nope') } as never);
    await expect(storage.increment('abc', 1000, 1, 1000, 'default')).rejects.toThrow(
      /Unexpected throttler storage response/,
    );
  });
});
