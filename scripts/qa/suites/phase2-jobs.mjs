import assert from 'node:assert/strict';
import { registerQaUser } from '../lib/auth-flow.mjs';
import { loadBullmq } from '../lib/bullmq.mjs';
import { loadDotEnv } from '../lib/env.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase2-jobs';
const API_KEY = ['sk', 'or', 'v1', 'qa-jobs-key'].join('-');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, { timeoutMs = 15_000, intervalMs = 250, label = 'condition' } = {}) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < timeoutMs) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

export async function run({ root, apiUrl, webUrl, stub }) {
  const { userId, email, password } = await registerQaUser(apiUrl, webUrl);
  const query = (q) => sql(root, q);

  const loginRes = await fetch(`${apiUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: webUrl },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200);
  const rawCookies = loginRes.headers.getSetCookie?.() ?? [loginRes.headers.get('set-cookie') ?? ''];
  const cookie = rawCookies.map((c) => c.split(';')[0]).find((c) => c.startsWith('cg_token='));
  assert.ok(cookie, 'login sets cg_token cookie');

  stub.reset();
  stub.set({ usage: 10, status: 200 });
  const createRes = await fetch(`${apiUrl}/connections`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: webUrl, Cookie: cookie },
    body: JSON.stringify({ provider: 'openrouter', label: 'QA jobs key', apiKey: API_KEY }),
  });
  assert.equal(createRes.status, 201);
  const { connection } = await createRes.json();

  const dotenv = loadDotEnv(root);
  const redisUrl = process.env.REDIS_URL || dotenv.REDIS_URL || 'redis://localhost:6379';
  const { Queue, Redis } = loadBullmq(root);
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue('usage-sync', { connection: redis });
  const lockKey = `costguard:lock:usage-sync:${connection.id}`;
  const directJobs = [];
  const clearLoginThrottleKeys = async () => {
    const keys = await redis.keys('costguard:throttle:login:*');
    if (keys.length > 0) await redis.del(...keys);
  };

  try {
    // 1. Scheduler registered idempotently with template retry options.
    // QA runner overrides USAGE_SYNC_CRON to '0 0 0 1 1 *' (never fires mid-QA).
    const schedulers = await queue.getJobSchedulers();
    const scheduler = schedulers.find(
      (s) => (s.template?.name ?? s.name) === 'fan-out' && s.pattern === '0 0 0 1 1 *',
    );
    assert.ok(scheduler, 'usage-sync-cron scheduler is registered with USAGE_SYNC_CRON');
    assert.equal(scheduler.key, 'usage-sync-cron');
    assert.equal(scheduler.template?.opts?.attempts, 4);
    assert.equal(scheduler.template?.opts?.backoff?.type, 'exponential');
    console.log('  ✓ BullMQ job scheduler registered with exponential retry options');

    // 2. Throttler writes to the shared Redis store and enforces the real Lua boundary.
    const listRes = await fetch(`${apiUrl}/connections`, { headers: { Cookie: cookie } });
    assert.equal(listRes.status, 200);
    const throttleKeys = await redis.keys('costguard:throttle:*');
    assert.ok(throttleKeys.length > 0, 'throttler storage keys exist in Redis');

    await clearLoginThrottleKeys();
    const wrongLogin = () =>
      fetch(`${apiUrl}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Origin: webUrl },
        body: JSON.stringify({ email, password: 'wrong-password' }),
      });
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const res = await wrongLogin();
      await res.text();
      assert.equal(res.status, 401, `wrong-password login #${attempt} returns 401`);
    }
    const blocked = await wrongLogin();
    await blocked.text();
    assert.equal(blocked.status, 429, '6th wrong-password login is rate-limited');
    const retryAfter = blocked.headers.get('retry-after-login');
    assert.ok(
      retryAfter !== null && /^\d+$/.test(retryAfter.trim()) && Number(retryAfter) > 0,
      `Retry-After-login header is positive (got ${retryAfter})`,
    );
    const blockKeys = await redis.keys('costguard:throttle:login:*:block');
    assert.ok(blockKeys.length > 0, 'login block key exists in Redis');
    await clearLoginThrottleKeys();
    console.log(
      '  ✓ shared Redis rate-limit store enforces the login boundary (5×401 → 429 + Retry-After-login + block key)',
    );

    // 3. Fan-out job → worker syncs the connection through ConnectionsService.
    stub.set({ usage: 14, status: 200 });
    await queue.add('fan-out', {}, { removeOnComplete: true, removeOnFail: true });
    await waitFor(
      () =>
        query(
          `select last_snapshot_usage from provider_connections where id = '${connection.id}'`,
        )[0] === '14.000000',
      { label: 'worker delta sync' },
    );
    const txCount = query(
      `select count(*) from usage_transactions where connection_id = '${connection.id}'`,
    )[0];
    assert.equal(txCount, '2');
    console.log('  ✓ queued usage-sync worker wrote exactly the positive delta');

    // 4. Transient 503 → delayed retry with backoff → succeeds after recovery.
    stub.set({ status: 503, usage: 16 });
    await queue.add('fan-out', {}, { removeOnComplete: true, removeOnFail: true });
    const delayed = await waitFor(
      async () => {
        const jobs = await queue.getDelayed();
        return jobs.find(
          (j) => j.name === 'sync-connection' && j.data?.connectionId === connection.id,
        );
      },
      { label: 'delayed retry job' },
    );
    assert.ok(delayed.opts.attempts >= 2);
    stub.set({ status: 200, usage: 16 });
    await waitFor(
      () =>
        query(
          `select last_snapshot_usage from provider_connections where id = '${connection.id}'`,
        )[0] === '16.000000',
      { timeoutMs: 20_000, label: 'retry success' },
    );
    console.log('  ✓ transient failure became a delayed retry and succeeded after backoff');

    // 5. Distributed per-connection lock skips duplicate work and releases cleanly.
    await redis.set(lockKey, 'qa-lock-holder', 'PX', 60_000);
    stub.set({ status: 200, usage: 17 });
    const lockedJob = await queue.add(
      'sync-connection',
      { connectionId: connection.id, userId },
      { attempts: 1, removeOnComplete: false },
    );
    directJobs.push(lockedJob);
    await waitFor(async () => (await lockedJob.getState()) === 'completed', {
      label: 'locked job completion',
    });
    const completedLocked = await queue.getJob(lockedJob.id);
    assert.deepEqual(completedLocked?.returnvalue, { skipped: 'locked' });
    assert.equal(
      query(
        `select last_snapshot_usage from provider_connections where id = '${connection.id}'`,
      )[0],
      '16.000000',
    );
    await redis.del(lockKey);
    const unlockedJob = await queue.add(
      'sync-connection',
      { connectionId: connection.id, userId },
      { attempts: 1, removeOnComplete: false },
    );
    directJobs.push(unlockedJob);
    await waitFor(async () => (await unlockedJob.getState()) === 'completed', {
      label: 'unlocked job completion',
    });
    assert.equal(await redis.exists(lockKey), 0, 'worker released the distributed lock');
    assert.equal(
      query(
        `select last_snapshot_usage from provider_connections where id = '${connection.id}'`,
      )[0],
      '17.000000',
    );
    const completedUnlocked = await queue.getJob(unlockedJob.id);
    assert.deepEqual(completedUnlocked?.returnvalue, {
      synced: true,
      deltaMicroUsd: 1_000_000,
    });
    console.log('  ✓ distributed lock skips held connections and releases cleanly');
  } finally {
    for (const job of directJobs) {
      try {
        const fresh = await queue.getJob(job.id);
        if (fresh) await fresh.remove();
      } catch {
        /* best-effort cleanup */
      }
    }
    await redis.del(lockKey).catch(() => undefined);
    await clearLoginThrottleKeys().catch(() => undefined);
    const remainingThrottleKeys = await redis.keys('costguard:throttle:*').catch(() => []);
    if (remainingThrottleKeys.length > 0) {
      await redis.del(...remainingThrottleKeys).catch(() => undefined);
    }
    try {
      const cleanupRes = await fetch(`${apiUrl}/connections/${connection.id}`, {
        method: 'DELETE',
        headers: { Origin: webUrl, Cookie: cookie },
      });
      await cleanupRes.text();
      if (cleanupRes.status !== 204) {
        console.warn(`  ! connection cleanup returned HTTP ${cleanupRes.status}`);
      }
    } catch {
      /* best-effort cleanup */
    }
    await queue.close().catch(() => undefined);
    if (redis.status !== 'end') redis.disconnect();
  }
}
