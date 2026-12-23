import { describe, expect, it, vi } from 'vitest';
import { RedisLockService } from './redis-lock.service.js';

describe('RedisLockService', () => {
  it('acquires with SET NX PX and returns a random token', async () => {
    const set = vi.fn(async () => 'OK');
    const service = new RedisLockService({ set, eval: vi.fn() } as never);
    const token = await service.acquire('usage-sync:abc', 60_000);
    expect(token).toEqual(expect.any(String));
    expect(set).toHaveBeenCalledWith(
      'costguard:lock:usage-sync:abc',
      token,
      'PX',
      60_000,
      'NX',
    );
  });

  it('returns null when lock is already held', async () => {
    const service = new RedisLockService({ set: vi.fn(async () => null), eval: vi.fn() } as never);
    await expect(service.acquire('usage-sync:abc', 1000)).resolves.toBeNull();
  });

  it('releases with compare-and-delete Lua script', async () => {
    const evalMock = vi.fn(async () => 1);
    const service = new RedisLockService({ set: vi.fn(), eval: evalMock } as never);
    await service.release('usage-sync:abc', 'token-1');
    expect(evalMock).toHaveBeenCalledWith(
      expect.stringContaining('redis.call("get", KEYS[1]) == ARGV[1]'),
      1,
      'costguard:lock:usage-sync:abc',
      'token-1',
    );
  });
});
