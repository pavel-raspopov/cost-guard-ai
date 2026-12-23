import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export function clearThrottleKeys(root) {
  const cwd = resolve(root);
  const compose = ['compose', '-f', 'infra/docker/compose.yml', 'exec', '-T', 'redis'];
  const out = execFileSync(
    'docker',
    [...compose, 'redis-cli', '--scan', '--pattern', 'costguard:throttle:*'],
    { cwd, encoding: 'utf8' },
  );
  const keys = out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (keys.length === 0) return;
  execFileSync('docker', [...compose, 'redis-cli', 'del', ...keys], { cwd, encoding: 'utf8' });
}

/** Fail fast with a clear hint when the dev Redis container is not running. */
export function assertRedis(root) {
  try {
    const out = execFileSync(
      'docker',
      [
        'compose',
        '-f',
        'infra/docker/compose.yml',
        'exec',
        '-T',
        'redis',
        'redis-cli',
        'ping',
      ],
      { cwd: resolve(root), encoding: 'utf8' },
    ).trim();
    if (out !== 'PONG') throw new Error(`unexpected redis-cli response: ${out}`);
  } catch (err) {
    throw new Error(
      `Redis is not reachable via docker compose — start it with: docker compose -f infra/docker/compose.yml up -d redis. ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }
}
