import { createRequire } from 'node:module';
import { join } from 'node:path';

/** Resolve bullmq + ioredis from the API package (pnpm strict layout). */
export function loadBullmq(root) {
  const require = createRequire(join(root, 'apps/api/package.json'));
  const bullmq = require('bullmq');
  const ioredis = require('ioredis');
  const RedisCtor = ioredis.default ?? ioredis;
  return { Queue: bullmq.Queue, Redis: RedisCtor };
}
