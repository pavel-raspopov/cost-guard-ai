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
  // 409 = live duplicate-name conflict; 500 = forced rollup/load failures via interception below.
  const sweep = attachConsoleSweep(page, { allowStatuses: [409, 500] });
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

  // Force specific API failures without touching the real API: 'fail-rollup-once'
  // fails the next rollup GET; 'fail-load' fails subscription list/rollup page-load GETs.
  let interceptMode = null;
  const apiSubscriptions = `${apiUrl}/subscriptions`;
  const forcedErrorHeaders = {
    'Access-Control-Allow-Origin': webUrl,
    'Access-Control-Allow-Credentials': 'true',
    'Content-Type': 'application/json',
  };
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    const isRollup = req.method() === 'GET' && url === `${apiSubscriptions}/rollup`;
    const isList = req.method() === 'GET' && url === apiSubscriptions;
    if (interceptMode === 'fail-rollup-once' && isRollup) {
      interceptMode = null;
      void req
        .respond({
          status: 500,
          headers: forcedErrorHeaders,
          body: JSON.stringify({ message: 'QA forced rollup failure' }),
        })
        .catch(() => {});
      return;
    }
    if (interceptMode === 'fail-load' && (isList || isRollup)) {
      void req
        .respond({
          status: 500,
          headers: forcedErrorHeaders,
          body: JSON.stringify({ message: 'QA forced load failure' }),
        })
        .catch(() => {});
      return;
    }
    void req.continue().catch(() => {});
  });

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

    // Dialog dismiss seams (live): Escape and backdrop click close without creating a row.
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert.equal(userSubCount(), 0, 'Escape close creates no row');
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    const centerCheck = await page.evaluate(() => {
      const rect = document.querySelector('dialog[open]').getBoundingClientRect();
      return { centered: Math.abs(rect.left - (window.innerWidth - rect.width) / 2) <= 2 };
    });
    assert.equal(centerCheck.centered, true, 'dialog is centered (not stuck at 0,0)');
    const viewport = page.viewport();
    await page.mouse.click(viewport.width - 5, viewport.height - 5);
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert.equal(userSubCount(), 0, 'backdrop close creates no row');
    console.log('  ✓ Escape and backdrop clicks close the dialog without saving');

    // Unhappy path: client-side validation blocks submit with a friendly alert and no DB row.
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    await clickButtonByText('dialog[open]', 'Create subscription');
    await page.waitForFunction(() =>
      Boolean(document.querySelector('dialog[open] [role="alert"]')),
    );
    const validationAlert = await page.$eval(
      'dialog[open] [role="alert"]',
      (el) => el.textContent ?? '',
    );
    assert.ok(
      validationAlert.includes('Enter a name'),
      `friendly validation copy: ${validationAlert}`,
    );
    assert.ok(!validationAlert.includes('Too small'));
    assert.equal(userSubCount(), 0, 'invalid submit inserts no row');
    await clickButtonByText('dialog[open]', 'Cancel');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    console.log(
      '  ✓ friendly client validation alert blocks empty submit, nothing inserted, Cancel closes',
    );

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

    // Duplicate name (case-insensitive) -> API 409 message inside the dialog, no new row.
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    await fillInput(page, 'dialog[open] input[name="name"]', '  cursor pro  ');
    await fillInput(page, 'dialog[open] input[name="priceUsd"]', '20.00');
    await clickButtonByText('dialog[open]', 'Create subscription');
    await page.waitForFunction(() =>
      Boolean(document.querySelector('dialog[open] [role="alert"]')),
    );
    const duplicateAlert = await page.$eval(
      'dialog[open] [role="alert"]',
      (el) => el.textContent ?? '',
    );
    assert.ok(
      duplicateAlert.includes('A subscription with this name already exists'),
      `duplicate alert: ${duplicateAlert}`,
    );
    assert.equal(userSubCount(), 1, 'duplicate name inserts no row');
    await clickButtonByText('dialog[open]', 'Cancel');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    console.log(
      '  ✓ duplicate name (case-insensitive) shows API 409 message in dialog, no row added',
    );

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
    // Fail the post-mutation rollup refresh: create must still succeed for the user
    // and the rollup must stay correct via the locally derived fallback.
    interceptMode = 'fail-rollup-once';
    await clickButtonByText('dialog[open]', 'Create subscription');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await waitText('Annual SaaS');
    await waitText('$10.00');
    await waitText('$30.00');
    await waitText('2 active');
    await waitText('in 12 days');
    console.log(
      '  ✓ yearly $120 normalizes to $10/mo; rollup $30/mo, 2 active, renewal in 12 days (refresh 500 → local rollup fallback)',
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
    await page.waitForFunction(() => {
      const btn = document.querySelector('[aria-label="Activate Annual SaaS"]');
      return Boolean(btn && !btn.disabled);
    });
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

    // Failed initial load: API message banner, no fake zero/empty data, Retry recovers.
    interceptMode = 'fail-load';
    await page.goto(`${webUrl}/dashboard/subscriptions`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(document.querySelector('[role="alert"]')));
    const loadErrorText = await page.evaluate(() => document.body.textContent ?? '');
    assert.ok(
      loadErrorText.includes('QA forced load failure'),
      `API error message shown: ${loadErrorText.slice(0, 300)}`,
    );
    assert.ok(!loadErrorText.includes('$0.00'), 'no fake $0.00 on failed initial load');
    assert.ok(
      !loadErrorText.includes('No subscriptions yet'),
      'no fake empty ledger on failed load',
    );
    interceptMode = null;
    await clickButtonByText(null, 'Retry');
    await waitText('Annual SaaS');
    await waitText('$10.00');
    await waitText('1 active');
    assert.equal(await page.$('[role="alert"]'), null);
    console.log('  ✓ failed initial load: API error banner without fake zero data; Retry recovers');

    // Overview shows the live subscriptions card both with zero usage and with usage present.
    await page.goto(`${webUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
    await waitText('No usage yet');
    await waitText('$10.00');
    await waitText('1 active');
    assert.ok(await page.$('a[href="/dashboard/subscriptions"]'));
    const emptyOverview = await page.evaluate(() => document.body.textContent ?? '');
    assert.ok(!emptyOverview.includes('Subscriptions arrive in Phase 3'));
    // Seed one tiny usage row through the session-cookie API so the usage cards render too.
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
    console.log(
      '  ✓ Overview shows live subscriptions card with empty usage and with usage present',
    );

    // UTC+13 user: stored date-only renewal displays on its calendar day (no +1 shift).
    query(`update users set timezone = 'Pacific/Auckland' where id = '${userId}'`);
    await page.goto(`${webUrl}/dashboard/subscriptions`, { waitUntil: 'domcontentloaded' });
    await waitText('Annual SaaS');
    await clickButtonByText(null, 'Add subscription');
    await page.waitForSelector('dialog[open]');
    await fillInput(page, 'dialog[open] input[name="name"]', 'Auckland Check');
    await fillInput(page, 'dialog[open] input[name="priceUsd"]', '1.00');
    await fillInput(page, 'dialog[open] input[name="nextRenewalAt"]', '2027-01-06');
    await clickButtonByText('dialog[open]', 'Create subscription');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await waitText('Auckland Check');
    await waitText('Jan 6, 2027');
    const aucklandText = await page.evaluate(() => document.body.textContent ?? '');
    assert.ok(!aucklandText.includes('Jan 7, 2027'), 'renewal date did not shift in UTC+13');
    console.log('  ✓ UTC+13 user sees renewal Jan 6, 2027 (no timezone shift)');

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
