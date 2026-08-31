// CI guard: the emitted stylesheet must contain compiled Tailwind utilities.
// A "dead pipeline" (PostCSS config not applied) leaves raw directives and no
// utilities — which tests and static checks cannot see. Regression 2026-08-31.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'apps/web/dist/web/browser';
const cssFiles = readdirSync(dir).filter((f) => f.endsWith('.css'));
if (cssFiles.length === 0) {
  console.error('FAIL: no stylesheet emitted by the web build');
  process.exit(1);
}
// Every emitted stylesheet must be live — a dead one anywhere is a failure.
const css = cssFiles.map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');

// Minified CSS has no space before the brace; keep both variants anyway.
const hasRule = (selector) => css.includes(`${selector}{`) || css.includes(`${selector} {`);

for (const selector of ['.flex', '.text-ink', '.bg-bg']) {
  if (!hasRule(selector)) {
    console.error(
      `FAIL: emitted CSS is missing utility "${selector}" — the Tailwind pipeline is dead`,
    );
    process.exit(1);
  }
}
if (css.includes('@tailwind utilities;')) {
  console.error('FAIL: emitted CSS contains raw @tailwind directives — PostCSS did not run');
  process.exit(1);
}
console.log(`stylesheet probe OK: ${cssFiles.join(', ')} (${css.length} bytes)`);
