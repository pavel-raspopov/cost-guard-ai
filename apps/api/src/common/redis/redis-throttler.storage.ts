import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { REDIS_CLIENT } from './redis.constants.js';

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

const INCREMENT_SCRIPT = `
local hitsKey = KEYS[1]
local blockKey = KEYS[2]
local ttl = tonumber(ARGV[1])
local blockDuration = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])

if blockDuration > 0 then
  local blockPttl = redis.call('PTTL', blockKey)
  if blockPttl > 0 then
    local hits = tonumber(redis.call('GET', hitsKey) or '0')
    local hitsPttl = math.max(redis.call('PTTL', hitsKey), 0)
    return { hits, hitsPttl, 1, blockPttl }
  end
end

local totalHits = redis.call('INCR', hitsKey)
if totalHits == 1 or redis.call('PTTL', hitsKey) < 0 then
  redis.call('PEXPIRE', hitsKey, ttl)
end
local timeToExpire = math.max(redis.call('PTTL', hitsKey), 0)

if blockDuration > 0 and totalHits > limit then
  redis.call('SET', blockKey, '1', 'PX', blockDuration)
  return { totalHits, timeToExpire, 1, blockDuration }
end
return { totalHits, timeToExpire, 0, 0 }
`;

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const hitsKey = `costguard:throttle:${throttlerName}:${key}:hits`;
    const blockKey = `costguard:throttle:${throttlerName}:${key}:block`;
    const raw = await this.redis.eval(
      INCREMENT_SCRIPT,
      2,
      hitsKey,
      blockKey,
      String(ttl),
      String(blockDuration),
      String(limit),
    );
    if (!Array.isArray(raw) || raw.length < 4) {
      throw new Error('Unexpected throttler storage response');
    }
    const [totalHits, timeToExpireMs, isBlocked, timeToBlockMs] = (
      raw as unknown[]
    ).map((v) => Number(v)) as [number, number, number, number];
    return {
      totalHits,
      timeToExpire: Math.ceil(timeToExpireMs / 1000),
      isBlocked: isBlocked === 1,
      timeToBlockExpire: Math.ceil(timeToBlockMs / 1000),
    };
  }
}
