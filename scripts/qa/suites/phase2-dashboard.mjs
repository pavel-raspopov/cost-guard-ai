import assert from 'node:assert/strict';
import { loginThroughUi, registerQaUser } from '../lib/auth-flow.mjs';
import { attachConsoleSweep } from '../lib/console-sweep.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase2-dashboard';
const addIsoDays = (date, days) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export async function run({ browser, root, apiUrl, webUrl }) {
  const { userId, email, password } = await registerQaUser(apiUrl, webUrl);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const sweep = attachConsoleSweep(page);
  const query = (q) => sql(root, q);
  const waitText = (text) =>
    page.waitForFunction((t) => (document.body.textContent ?? '').includes(t), {}, text);

  try {
    await loginThroughUi(page, webUrl, email, password);

    // Empty state on Overview (no mock numbers, live empty ticker + CTA).
    await waitText('No usage yet');
    await waitText('Add a provider key');
    await waitText('No alerts');
    const overviewText = await page.evaluate(() => document.body.textContent ?? '');
    assert.ok(!overviewText.includes('$96.41'), 'mock overview spend is gone');
    console.log('  ✓ Overview shows live empty state, not mock data');

    // Empty state on Usage + presets visible.
    await page.goto(`${webUrl}/dashboard/usage`, { waitUntil: 'domcontentloaded' });
    await waitText('No usage in this range');
    assert.ok(await page.$('button::-p-text(90d)'));
    console.log('  ✓ Usage shows live empty state with range presets');

    // Seed deterministic manual usage through the session-cookie API:
    // today $11.25 openai/gpt-qa + $2.50 anthropic/claude-qa, plus $4.00 40 days ago.
    const today = new Date().toISOString().slice(0, 10);
    const oldDate = addIsoDays(today, -40);
    const postUsage = (body) =>
      page.evaluate(
        async ({ base, payload }) => {
          const res = await fetch(`${base}/usage`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
          });
          return res.status;
        },
        { base: apiUrl, payload: body },
      );
    assert.equal(
      await postUsage({ provider: 'openai', model: 'gpt-qa', costUsd: '11.25', occurredAt: today }),
      201,
    );
    assert.equal(
      await postUsage({
        provider: 'anthropic',
        model: 'claude-qa',
        costUsd: '2.50',
        occurredAt: today,
      }),
      201,
    );
    assert.equal(
      await postUsage({
        provider: 'openai',
        model: 'gpt-qa',
        costUsd: '4.00',
        occurredAt: oldDate,
      }),
      201,
    );

    // Overview now renders live aggregates.
    await page.goto(`${webUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
    await waitText('$13.75');
    await waitText('gpt-qa');
    await waitText('No budget yet');
    await waitText('Subscriptions arrive in Phase 3');
    assert.ok(await page.$('cg-chart-line svg[aria-label="Daily spend, last 30 days"]'));
    console.log('  ✓ Overview renders live month total, chart, top models');

    // Usage default 30d excludes the 40-day-old row; 90d includes it ($17.75).
    await page.goto(`${webUrl}/dashboard/usage`, { waitUntil: 'domcontentloaded' });
    await waitText('$13.75');
    await waitText('gpt-qa');
    await waitText('claude-qa');
    await waitText('openai');
    await waitText('anthropic');
    assert.ok(await page.$('a[href*="/usage/export.csv?from="]'));
    assert.ok(await page.$('cg-chart-bars svg'));
    await page.click('button::-p-text(90d)');
    await waitText('$17.75');
    console.log(
      '  ✓ Usage renders live stats/tables/chart/CSV link; 90d preset includes older spend',
    );

    // Mobile floor (375px): bottom nav visible and no horizontal overflow on live pages.
    await page.setViewport({ width: 375, height: 812 });
    for (const path of ['/dashboard', '/dashboard/usage', '/dashboard/settings']) {
      await page.goto(`${webUrl}${path}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => (document.body.textContent ?? '').length > 20,
      );
      const layout = await page.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Dashboard mobile"]');
        const rect = nav?.getBoundingClientRect();
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          navVisible: Boolean(rect && rect.width > 0 && rect.height > 0),
        };
      });
      assert.ok(
        layout.scrollWidth <= layout.innerWidth,
        `${path} has horizontal overflow at 375px (${layout.scrollWidth} > ${layout.innerWidth})`,
      );
      assert.equal(layout.navVisible, true, `${path} shows the mobile bottom nav at 375px`);
    }
    console.log('  ✓ mobile 375px: bottom nav visible, no horizontal overflow on live pages');

    // Unhappy path: authenticated session can still get API error state via forced 500? Skip here; component spec covers it.
    sweep.assertClean();
    console.log('  ✓ console clean');
  } finally {
    await page.close();
    await context.close();
    query(`delete from users where id = '${userId}'`);
    assert.equal(
      query(`select count(*) from usage_transactions where user_id = '${userId}'`)[0],
      '0',
    );
    console.log('  ✓ cleanup cascade-deletes the QA user and usage rows');
  }
}
