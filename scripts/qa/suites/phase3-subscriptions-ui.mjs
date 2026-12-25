import assert from 'node:assert/strict';
import { fillInput, loginThroughUi, registerQaUser } from '../lib/auth-flow.mjs';
import { attachConsoleSweep } from '../lib/console-sweep.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase3-subscriptions-ui';

export async function run({ browser, root, apiUrl, webUrl }) {
  const { userId, email, password } = await registerQaUser(apiUrl, webUrl);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const sweep = attachConsoleSweep(page);
  const query = (q) => sql(root, q);
  const waitText = (text) =>
    page.waitForFunction((t) => (document.body.textContent ?? '').includes(t), {}, text);
  const setSelect = (selector, value) =>
    page.$eval(
      selector,
      (el, next) => {
        el.value = next;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      },
      value,
    );
  const clickButtonByText = async (scope, text) => {
    const clicked = await page.evaluate(
      ({ scopeSel, label }) => {
        const rootEl = scopeSel ? document.querySelector(scopeSel) : document;
        if (!rootEl) return false;
        const btn = Array.from(rootEl.querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === label,
        );
        if (!btn) return false;
        btn.click();
        return true;
      },
      { scopeSel: scope, label: text },
    );
    assert.ok(clicked, `button "${text}" found in ${scope ?? 'document'}`);
  };
  const userSubCount = () =>
    Number(query(`select count(*) from subscriptions where user_id = '${userId}'`));

  try {
    await loginThroughUi(page, webUrl, email, password);

    // Empty states on the subscriptions page + rollup card (no placeholder copy).
    await page.goto(`${webUrl}/dashboard/subscriptions`, { waitUntil: 'domcontentloaded' });
    await waitText('No subscriptions yet');
    await waitText('Add your first subscription');
    await waitText('$0.00');
    const emptyText = await page.evaluate(() => document.body.textContent ?? '');
    assert.ok(!emptyText.includes('Wiring in Phase 3'), 'placeholder copy is gone');
    console.log('  ✓ empty subscriptions ledger + $0.00 rollup, placeholder removed');

    // Unhappy path: client-side validation blocks submit with an alert and no DB row.
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    await clickButtonByText('dialog[open]', 'Create subscription');
    await page.waitForFunction(() =>
      Boolean(document.querySelector('dialog[open] [role="alert"]')),
    );
    assert.equal(userSubCount(), 0, 'invalid submit inserts no row');
    await clickButtonByText('dialog[open]', 'Cancel');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    console.log('  ✓ client validation alert blocks empty submit, nothing inserted, Cancel closes');

    // Happy path: create Cursor Pro via real clicks (trimmed name, monthly $20).
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    await fillInput(page, 'dialog[open] input[name="name"]', '  Cursor Pro  ');
    await fillInput(page, 'dialog[open] input[name="vendor"]', 'Anysphere');
    await setSelect('dialog[open] select[name="category"]', 'ai_tool');
    await fillInput(page, 'dialog[open] input[name="priceUsd"]', '20.00');
    await setSelect('dialog[open] select[name="billingCycle"]', 'monthly');
    await clickButtonByText('dialog[open]', 'Create subscription');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await waitText('Cursor Pro');
    await waitText('$20.00');
    await waitText('1 active');
    assert.equal(
      query(
        `select price_micro_usd from subscriptions where user_id = '${userId}' and name = 'Cursor Pro'`,
      )[0],
      '20000000',
    );
    console.log('  ✓ add dialog creates Cursor Pro ($20/mo, DB exact, name trimmed)');

    // Create Annual SaaS via real clicks ($120/year -> $10/mo, renewal date).
    const today = new Date().toISOString().slice(0, 10);
    const renewal = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10);
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    await fillInput(page, 'dialog[open] input[name="name"]', 'Annual SaaS');
    await setSelect('dialog[open] select[name="category"]', 'saas');
    await fillInput(page, 'dialog[open] input[name="priceUsd"]', '120.00');
    await setSelect('dialog[open] select[name="billingCycle"]', 'yearly');
    await fillInput(page, 'dialog[open] input[name="nextRenewalAt"]', renewal);
    await clickButtonByText('dialog[open]', 'Create subscription');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await waitText('Annual SaaS');
    await waitText('$10.00');
    await waitText('$30.00');
    await waitText('2 active');
    await waitText('in 12 days');
    console.log(
      '  ✓ yearly $120 normalizes to $10/mo; rollup $30/mo, 2 active, renewal in 12 days',
    );

    // Reload persistence: rows + rollup come back from the live API.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitText('Cursor Pro');
    await waitText('Annual SaaS');
    await waitText('$30.00');
    await waitText('2 active');
    console.log('  ✓ reload persists ledger and rollup from the live API');

    // Edit: prefilled dialog, change price to $25 and clear vendor -> rollup $35/mo.
    await page.click('[aria-label="Edit Cursor Pro"]');
    await page.waitForSelector('dialog[open]');
    assert.equal(
      await page.$eval('dialog[open] input[name="name"]', (el) => el.value),
      'Cursor Pro',
    );
    assert.equal(await page.$eval('dialog[open] input[name="priceUsd"]', (el) => el.value), '20');
    await fillInput(page, 'dialog[open] input[name="vendor"]', '');
    await fillInput(page, 'dialog[open] input[name="priceUsd"]', '25.00');
    await clickButtonByText('dialog[open]', 'Save changes');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await waitText('$25.00');
    await waitText('$35.00');
    assert.equal(
      query(
        `select coalesce(vendor, 'NULL') from subscriptions where user_id = '${userId}' and name = 'Cursor Pro'`,
      )[0],
      'NULL',
    );
    console.log(
      '  ✓ edit dialog prefilled, price $25/mo + vendor cleared (DB NULL), rollup $35/mo',
    );

    // Deactivate / reactivate Annual SaaS via row action buttons.
    await page.click('[aria-label="Deactivate Annual SaaS"]');
    await waitText('$25.00');
    await waitText('1 active');
    await page.click('[aria-label="Activate Annual SaaS"]');
    await waitText('$35.00');
    await waitText('2 active');
    console.log(
      '  ✓ deactivate removes it from rollup ($25, 1 active); activate restores ($35, 2 active)',
    );

    // Mobile floor (375px): no horizontal overflow outside the scrollable table, fixed bottom nav,
    // and the add dialog fits the viewport.
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(`${webUrl}/dashboard/subscriptions`, { waitUntil: 'domcontentloaded' });
    await waitText('$35.00');
    const layout = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Dashboard mobile"]');
      const navRect = nav?.getBoundingClientRect();
      const overflowers = Array.from(document.querySelectorAll('main *'))
        .filter((node) => {
          if (node.closest('.overflow-x-auto')) return false;
          const r = node.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1;
        })
        .map((node) => `${node.tagName.toLowerCase()}.${node.className}`.slice(0, 80))
        .slice(0, 5);
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        navVisible: Boolean(navRect && navRect.width > 0 && navRect.height > 0),
        navPosition: nav ? getComputedStyle(nav).position : '',
        overflowers,
      };
    });
    assert.ok(
      layout.scrollWidth <= layout.innerWidth,
      `subscriptions page overflows horizontally at 375px (${layout.scrollWidth} > ${layout.innerWidth})`,
    );
    assert.deepEqual(layout.overflowers, []);
    assert.equal(layout.navVisible, true);
    assert.equal(layout.navPosition, 'fixed');
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    const dialogBox = await page.$eval('dialog[open]', (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width };
    });
    assert.ok(dialogBox.left >= 0 && dialogBox.right <= 375, 'dialog fits the 375px viewport');
    await clickButtonByText('dialog[open]', 'Cancel');
    await page.setViewport({ width: 1280, height: 800 });
    console.log('  ✓ mobile 375px: no overflow, fixed bottom nav, dialog fits viewport');

    // Delete: Cancel keeps the row; confirm delete removes it, rollup falls to $10, DB row gone.
    await page.click('[aria-label="Delete Cursor Pro"]');
    await page.waitForSelector('dialog[open]');
    await clickButtonByText('dialog[open]', 'Cancel');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert.equal(userSubCount(), 2, 'cancel delete keeps rows');
    await page.click('[aria-label="Delete Cursor Pro"]');
    await page.waitForSelector('dialog[open]');
    await clickButtonByText('dialog[open]', 'Delete subscription');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await waitText('$10.00');
    await waitText('1 active');
    assert.equal(userSubCount(), 1, 'hard delete removed the row');
    assert.equal(
      Number(
        query(
          `select count(*) from subscriptions where user_id = '${userId}' and name = 'Cursor Pro'`,
        )[0],
      ),
      0,
    );
    console.log(
      '  ✓ delete confirm: cancel keeps row; confirm hard-deletes ($10/mo, 1 active left)',
    );

    // Overview subscriptions card is live (not the Phase 3 placeholder).
    await page.goto(`${webUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
    // Usage is empty for this QA user, so Overview shows its usage empty state first; seed one
    // tiny usage row through the session-cookie API so the live cards render.
    await page.evaluate(
      async ({ base, day }) => {
        await fetch(`${base}/usage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            provider: 'openai',
            model: 'gpt-qa',
            costUsd: '1.00',
            occurredAt: day,
          }),
        });
      },
      { base: apiUrl, day: today },
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitText('$1.00');
    await waitText('Subscriptions');
    await waitText('$10.00');
    await waitText('1 active');
    const overviewLoaded = await page.evaluate(() => document.body.textContent ?? '');
    assert.ok(!overviewLoaded.includes('Subscriptions arrive in Phase 3'));
    console.log('  ✓ Overview shows live subscriptions rollup card (placeholder gone)');

    sweep.assertClean();
    console.log('  ✓ console clean');
  } finally {
    await page.close();
    await context.close();
    query(`delete from users where id = '${userId}'`);
    assert.equal(userSubCount(), 0);
    assert.equal(query(`select count(*) from subscriptions where user_id = '${userId}'`)[0], '0');
    console.log('  ✓ cleanup cascade-deletes the QA user and subscription rows');
  }
}
