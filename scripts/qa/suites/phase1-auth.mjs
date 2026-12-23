import assert from 'node:assert/strict';
import { fillInput, loginThroughUi, registerQaUser } from '../lib/auth-flow.mjs';
import { attachConsoleSweep } from '../lib/console-sweep.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase1-auth';

export async function run({ browser, root, apiUrl, webUrl }) {
  const { userId, email, password } = await registerQaUser(apiUrl, webUrl);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const sweep = attachConsoleSweep(page, { allowStatuses: [401] });

  try {
    // Unhappy path: wrong password surfaces the API message.
    await page.goto(`${webUrl}/login`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[name="email"]');
    await fillInput(page, 'input[name="email"]', email);
    await fillInput(page, 'input[name="password"]', 'wrong-password');
    await page.waitForFunction(
      () => !(document.querySelector('button[type="submit"]')?.disabled ?? true),
    );
    await Promise.all([
      page.waitForSelector('[role="alert"]'),
      page.click('button[type="submit"]'),
    ]);
    const alert = await page.$eval('[role="alert"]', (el) => el.textContent ?? '');
    assert.match(alert, /Invalid email or password/);
    console.log('  ✓ login rejects a wrong password with the API message');

    // Happy path through the real form submit button.
    await fillInput(page, 'input[name="password"]', password);
    await page.waitForFunction(
      () => !(document.querySelector('button[type="submit"]')?.disabled ?? true),
    );
    await Promise.all([
      page.waitForFunction(() => location.pathname === '/dashboard'),
      page.click('button[type="submit"]'),
    ]);
    await page.waitForFunction(
      (em) => (document.body.textContent ?? '').includes(em),
      {},
      email,
    );
    console.log('  ✓ login lands on /dashboard with the session cookie');

    // Hard reload keeps the session (httpOnly cookie + /auth/me).
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => location.pathname === '/dashboard');
    await page.waitForFunction(
      (em) => (document.body.textContent ?? '').includes(em),
      {},
      email,
    );
    console.log('  ✓ reload keeps the authenticated session');

    // Sign out clears the cookie and returns to /login.
    await page.waitForFunction(() =>
      [...document.querySelectorAll('button')].some(
        (b) => b.textContent?.trim() === 'Sign out',
      ),
    );
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Sign out',
      );
      if (btn instanceof HTMLButtonElement) btn.click();
    });
    await page.waitForFunction(() => location.pathname === '/login');
    console.log('  ✓ sign out returns to /login');

    // Sanity: a fresh login still works (helper used by phase2).
    await loginThroughUi(page, webUrl, email, password);
    console.log('  ✓ re-login works');

    sweep.assertClean();
    console.log('  ✓ console clean (expected login 401 excluded)');
  } finally {
    await page.close();
    await context.close();
    sql(root, `delete from users where id = '${userId}'`);
  }
}
