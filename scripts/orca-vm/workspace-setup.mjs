#!/usr/bin/env node
// Orca workspace setup for this repo (runs inside the local-Docker workspace,
// and is safe on the Windows host too):
// - creates a minimal dev `.env` from `.env.example` only when `.env` is absent
//   (never copies a host `.env`);
// - installs dependencies with pnpm when node_modules is not present yet.
// Point DB/Redis at host.docker.internal inside the container (host Compose)
// or localhost on the desktop.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const envPath = resolve(root, '.env');
const inContainer = existsSync('/.dockerenv') || process.env.LOCAL_DOCKER_CONTAINER === '1';
const dbHost = inContainer ? 'host.docker.internal' : 'localhost';

if (!existsSync(envPath)) {
  const example = readFileSync(resolve(root, '.env.example'), 'utf8');
  const values = {
    NODE_ENV: 'development',
    DATABASE_URL: `postgres://costguard:costguard@${dbHost}:5433/costguard`,
    REDIS_URL: `redis://${dbHost}:6379`,
    JWT_SECRET: randomBytes(32).toString('hex'),
    TELEGRAM_BOT_TOKEN: 'dev-local-workspace-placeholder',
  };
  let out = example;
  for (const [key, value] of Object.entries(values)) {
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    out = pattern.test(out)
      ? out.replace(pattern, `${key}=${value}`)
      : `${out.trimEnd()}\n${key}=${value}\n`;
  }
  writeFileSync(envPath, out, { encoding: 'utf8', mode: 0o600 });
  console.error(`[local-docker] Created minimal dev .env (DATABASE_URL/REDIS_URL -> ${dbHost})`);
} else {
  console.error('[local-docker] Keeping existing .env');
}

const modulesMarker = resolve(root, 'node_modules/.modules.yaml');
if (!existsSync(modulesMarker)) {
  console.error('[local-docker] Installing dependencies with pnpm (skipping Chromium download)');
  const result = spawnSync('pnpm', ['install', '--frozen-lockfile'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      // Full browser QA inside the container is a documented follow-up; avoid
      // downloading Chromium for every disposable workspace.
      PUPPETEER_SKIP_DOWNLOAD: '1',
    },
  });
  if (result.status !== 0) {
    console.error('[local-docker] pnpm install failed');
    process.exit(result.status ?? 1);
  }
} else {
  console.error('[local-docker] node_modules already present; skipping pnpm install');
}
