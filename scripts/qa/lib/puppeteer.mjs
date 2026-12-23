import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Resolve puppeteer from the pnpm store (it is a transitive dependency of
 * impeccable — see skill-observations #10). Fresh repo root has no direct dep.
 */
export async function loadPuppeteer(root) {
  const pnpmDir = resolve(root, 'node_modules/.pnpm');
  const dir = readdirSync(pnpmDir).find((name) => name.startsWith('puppeteer@'));
  if (!dir) throw new Error('puppeteer not found in node_modules/.pnpm — run pnpm install');
  const pkgDir = join(pnpmDir, dir, 'node_modules/puppeteer');
  const require = createRequire(join(pkgDir, 'package.json'));
  return require(pkgDir);
}
