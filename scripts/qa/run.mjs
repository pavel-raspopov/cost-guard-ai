#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './lib/env.mjs';
import { loadPuppeteer } from './lib/puppeteer.mjs';
import { assertRedis, clearThrottleKeys } from './lib/redis.mjs';
import { startOpenRouterStub } from './lib/openrouter-stub.mjs';
import { startStaticServer } from './lib/static-server.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const argv = process.argv.slice(2);
const skipBuild = argv.includes('--skip-build');
const selected = argv.filter((a) => !a.startsWith('--'));
const API_URL = 'http://localhost:3000/api/v1';
const WEB_PORT = 4200;

function log(msg) {
  console.log(msg);
}

function buildIfNeeded() {
  if (skipBuild) return;
  log('QA: building workspace (pnpm build)…');
  const result =
    process.platform === 'win32'
      ? spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', 'pnpm build'], {
          cwd: root,
          stdio: 'inherit',
        })
      : spawnSync('pnpm', ['build'], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) {
    throw new Error('pnpm build failed — fix the build before running QA');
  }
}

async function assertPortFree(probeUrl, label) {
  try {
    await fetch(probeUrl);
    throw new Error(
      `${label} is already responding at ${probeUrl} — stop dev servers before running pnpm qa`,
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes('already responding')) throw err;
    // Connection refused = port free.
  }
}

async function waitForHttp(url, timeoutMs = 30_000) {
  const start = Date.now();
  let last = '';
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      last = `HTTP ${res.status}`;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url} (${last})`);
}

function tailFile(path, lines = 30) {
  try {
    return readFileSync(path, 'utf8').split(/\r?\n/).slice(-lines).join('\n');
  } catch {
    return '(no log)';
  }
}

async function stopApi(api) {
  if (!api || api.exitCode !== null) return;
  api.kill();
  await new Promise((resolvePromise) => {
    const timer = setTimeout(() => {
      if (process.platform === 'win32' && api.pid) {
        spawnSync('taskkill', ['/pid', String(api.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        api.kill('SIGKILL');
      }
    }, 3000);
    api.once('exit', () => {
      clearTimeout(timer);
      resolvePromise();
    });
  });
}

async function main() {
  await assertPortFree(`${API_URL}/health`, 'API');
  await assertPortFree(`http://localhost:${WEB_PORT}/`, 'Web');

  buildIfNeeded();
  assertRedis(root);
  // QA shares the dev Redis throttler store; clear stale counters so a repeat
  // run inside the 60s throttle window does not trip the login rate limit.
  clearThrottleKeys(root);

  const apiLogPath = join(root, '.tmp', 'qa-api.log');
  mkdirSync(join(root, '.tmp'), { recursive: true });
  const apiLogFd = openSync(apiLogPath, 'w');

  const stub = await startOpenRouterStub();
  const web = await startStaticServer(root, WEB_PORT);
  const dotenv = loadDotEnv(root);
  const apiEnv = {
    ...dotenv,
    ...process.env,
    NODE_ENV: 'development',
    PORT: '3000',
    PUBLIC_WEB_URL: web.url,
    OPENROUTER_BASE_URL: stub.baseUrl,
    USAGE_SYNC_CRON: '0 0 0 1 1 *',
  };

  const api = spawn(process.execPath, ['apps/api/dist/main.js'], {
    cwd: root,
    env: apiEnv,
    stdio: ['ignore', apiLogFd, apiLogFd],
    windowsHide: true,
  });

  let browser;
  let failed = false;
  try {
    try {
      await waitForHttp(`${API_URL}/health`);
    } catch (err) {
      throw new Error(
        `${err instanceof Error ? err.message : String(err)}\n--- API log ---\n${tailFile(apiLogPath)}`,
      );
    }

    const puppeteer = await loadPuppeteer(root);
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const suitesDir = join(root, 'scripts/qa/suites');
    const suiteFiles = readdirSync(suitesDir)
      .filter((f) => f.endsWith('.mjs'))
      .sort();
    let ran = 0;

    for (const file of suiteFiles) {
      const suitePath = join(suitesDir, file);
      const { name, run } = await import(`file://${suitePath.replace(/\\/g, '/')}?t=${Date.now()}`);
      const suiteName = name ?? file.replace(/\.mjs$/, '');
      if (
        selected.length > 0 &&
        !selected.includes(suiteName) &&
        !selected.includes(file.replace(/\.mjs$/, ''))
      ) {
        continue;
      }
      log(`\nQA suite: ${suiteName}`);
      try {
        // Suites are independent; clear shared Redis throttle state so logins
        // from earlier suites do not trip the login limit (phase2-jobs tests
        // the throttler boundary itself after clearing keys again).
        clearThrottleKeys(root);
        await run({
          root,
          browser,
          apiUrl: API_URL,
          webUrl: web.url,
          stub,
        });
        ran += 1;
      } catch (err) {
        failed = true;
        console.error(`\n✗ ${suiteName} failed: ${err instanceof Error ? err.stack : String(err)}`);
        console.error(`--- API log (tail) ---\n${tailFile(apiLogPath)}`);
        break;
      }
    }

    if (ran === 0 && !failed) {
      throw new Error('No QA suites matched/ran');
    }
    if (!failed) {
      log(`\nQA PASSED (${ran} suite${ran === 1 ? '' : 's'})`);
    }
  } catch (err) {
    failed = true;
    console.error(`QA error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    await web.close().catch(() => undefined);
    await stub.close().catch(() => undefined);
    await stopApi(api);
    closeSync(apiLogFd);
  }

  if (failed) process.exitCode = 1;
}

await main();
