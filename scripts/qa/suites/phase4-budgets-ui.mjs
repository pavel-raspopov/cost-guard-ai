import assert from 'node:assert/strict';
import { fillInput, loginThroughUi, registerQaUser } from '../lib/auth-flow.mjs';
import { attachConsoleSweep } from '../lib/console-sweep.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase4-budgets-ui';

async function loginCookie(apiUrl, webUrl, email, password) {
  const res = await fetch(`${apiUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: webUrl },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `API login returned HTTP ${res.status}`);
  const rawCookies = res.headers.getSetCookie?.() ?? [res.headers.get('set-cookie') ?? ''];
  const cookie = rawCookies.map((c) => c.split(';')[0]).find((c) => c.startsWith('cg_token='));
  assert.ok(cookie, 'API login sets cg_token cookie');
  return cookie;
}

export async function run({ browser, root, apiUrl, webUrl }) {
  const { userId, email, password } = await registerQaUser(apiUrl, webUrl);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  // 500 = forced budgets/status/alerts failures via request interception below.
  const sweep = attachConsoleSweep(page, { allowStatuses: [500] });
  const query = (q) => sql(root, q);
  const waitFor = (fn, ...args) => page.waitForFunction(fn, {}, ...args);
  const waitText = (text) =>
    page.waitForFunction(
      (t) => (document.body.textContent ?? '').replace(/\s+/g, ' ').includes(t),
      {},
      text,
    );
  const waitDialogOpen = () => page.waitForSelector('dialog[open]');
  const waitDialogClosed = () =>
    page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const waitNotice = (text) =>
    page.waitForFunction(
      (t) => {
        const el = document.querySelector('[role="status"][aria-live="polite"]');
        return Boolean(el && (el.textContent ?? '').includes(t));
      },
      {},
      text,
    );
  const waitCard = (cardName, texts = []) =>
    page.waitForFunction(
      ({ name, required }) => {
        const card = Array.from(document.querySelectorAll('cg-card')).find(
          (c) => c.querySelector('h2')?.textContent?.trim() === name,
        );
        if (!card) return false;
        const text = (card.textContent ?? '').replace(/\s+/g, ' ');
        return required.every((t) => text.includes(t));
      },
      {},
      { name: cardName, required: texts },
    );
  const waitNoCard = (cardName) =>
    page.waitForFunction(
      (name) =>
        !Array.from(document.querySelectorAll('cg-card')).some(
          (c) => c.querySelector('h2')?.textContent?.trim() === name,
        ),
      {},
      cardName,
    );
  const waitCardAlert = (cardName, includes) =>
    page.waitForFunction(
      ({ name, text }) => {
        const card = Array.from(document.querySelectorAll('cg-card')).find(
          (c) => c.querySelector('h2')?.textContent?.trim() === name,
        );
        const alert = card?.querySelector('[role="alert"]');
        return Boolean(alert && (alert.textContent ?? '').includes(text));
      },
      {},
      { name: cardName, text: includes },
    );
  const cardInfo = (cardName) =>
    page.evaluate((name) => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === name,
      );
      if (!card) return null;
      const badge = card.querySelector('cg-badge');
      const progress = card.querySelector('cg-progress-bar [role="progressbar"]');
      return {
        text: (card.textContent ?? '').replace(/\s+/g, ' ').trim(),
        badgeText: badge ? (badge.textContent ?? '').trim() : null,
        badgeClass: badge?.querySelector('span')?.className ?? '',
        hasProgress: Boolean(progress),
        progressNow: progress?.getAttribute('aria-valuenow') ?? null,
        moneyTexts: Array.from(card.querySelectorAll('cg-money')).map((m) =>
          (m.textContent ?? '').trim(),
        ),
      };
    }, cardName);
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
  const clickCardButton = async (cardName, text) => {
    const clicked = await page.evaluate(
      ({ name, label }) => {
        const card = Array.from(document.querySelectorAll('cg-card')).find(
          (c) => c.querySelector('h2')?.textContent?.trim() === name,
        );
        if (!card) return false;
        const btn = Array.from(card.querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === label,
        );
        if (!btn) return false;
        btn.click();
        return true;
      },
      { name: cardName, label: text },
    );
    assert.ok(clicked, `button "${text}" found in card "${cardName}"`);
  };

  const budgetCount = () =>
    Number(query(`select count(*) from budgets where user_id = '${userId}'`)[0]);
  const alertCount = () =>
    Number(query(`select count(*) from alert_events where user_id = '${userId}'`)[0]);
  const budgetId = (budgetName) =>
    query(`select id from budgets where user_id = '${userId}' and name = '${budgetName}'`)[0];

  // Force specific API failures without touching the real API:
  // fail-budgets-load fails both budget page-load GETs; fail-alerts-load fails
  // alert history GET; fail-status-once fails the next post-mutation status refresh.
  let interceptMode = null;
  const budgetsUrl = `${apiUrl}/budgets`;
  const statusUrl = `${apiUrl}/budgets/status`;
  const alertsUrl = `${apiUrl}/alerts`;
  const forcedErrorHeaders = {
    'Access-Control-Allow-Origin': webUrl,
    'Access-Control-Allow-Credentials': 'true',
    'Content-Type': 'application/json',
  };
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    const isGet = req.method() === 'GET';
    const fail = (message) => {
      void req
        .respond({
          status: 500,
          headers: forcedErrorHeaders,
          body: JSON.stringify({ message }),
        })
        .catch(() => {});
    };
    if (
      isGet &&
      interceptMode === 'fail-budgets-load' &&
      (url === budgetsUrl || url === statusUrl)
    ) {
      fail('QA forced budget failure');
      return;
    }
    if (isGet && interceptMode === 'fail-alerts-load' && url === alertsUrl) {
      fail('QA forced alerts failure');
      return;
    }
    if (isGet && interceptMode === 'fail-status-once' && url === statusUrl) {
      interceptMode = null;
      fail('QA forced status failure');
      return;
    }
    void req.continue().catch(() => {});
  });

  const cookie = await loginCookie(apiUrl, webUrl, email, password);
  const writeHeaders = {
    'content-type': 'application/json',
    Origin: webUrl,
    Cookie: cookie,
  };
  const postApi = async (path, body, label) => {
    const res = await fetch(`${apiUrl}${path}`, {
      method: 'POST',
      headers: writeHeaders,
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 201, `${label} returned HTTP ${res.status}`);
    return res.json();
  };

  try {
    await loginThroughUi(page, webUrl, email, password);

    // Overview with no usage still renders the empty budget card + link.
    await waitText('No usage yet');
    await waitText('No budget yet');
    await waitFor(() => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === 'Budget',
      );
      const link = card?.querySelector('a[href="/dashboard/budgets"]');
      return Boolean(
        card &&
        link &&
        (card.textContent ?? '').includes('No budget yet') &&
        (card.textContent ?? '').includes('Set up a budget'),
      );
    });
    console.log('  ✓ Overview shows No budget yet + Set up a budget link with empty usage');

    // Empty budgets page: empty states, no placeholder copy, no fake amounts/meters.
    await page.goto(`${webUrl}/dashboard/budgets`, { waitUntil: 'domcontentloaded' });
    await waitText('No budgets yet');
    await waitText('Add your first budget');
    await waitCard('Alert history', ['No alerts yet']);
    const emptyText = await page.evaluate(() =>
      (document.body.textContent ?? '').replace(/\s+/g, ' '),
    );
    assert.ok(!emptyText.includes('Wiring in Phase 4'), 'placeholder copy is gone');
    assert.ok(!emptyText.includes('$0.00'), 'no fake $0.00 rollup on empty budgets page');
    assert.equal(
      await page.$('cg-progress-bar'),
      null,
      'no fake progress meter before any budget exists',
    );
    assert.equal(budgetCount(), 0, 'new QA user has no budget rows');
    console.log(
      '  ✓ empty budgets page: No budgets yet, Add your first budget, No alerts yet, no fake amounts',
    );

    // Dialog seams: Escape and backdrop close; dialog is centered and fits.
    await clickButtonByText(null, 'Add budget');
    await waitDialogOpen();
    await page.keyboard.press('Escape');
    await waitDialogClosed();
    assert.equal(budgetCount(), 0, 'Escape close creates no row');

    await clickButtonByText(null, 'Add budget');
    await waitDialogOpen();
    const centered = await page.evaluate(() => {
      const rect = document.querySelector('dialog[open]').getBoundingClientRect();
      return {
        horizontal: Math.abs(rect.left - (window.innerWidth - rect.width) / 2),
        vertical: Math.abs(rect.top - (window.innerHeight - rect.height) / 2),
        fits:
          rect.left >= 0 &&
          rect.right <= window.innerWidth &&
          rect.top >= 0 &&
          rect.bottom <= window.innerHeight,
      };
    });
    assert.ok(
      centered.horizontal <= 2,
      `dialog horizontally centered (${centered.horizontal}px off)`,
    );
    assert.ok(centered.vertical <= 2, `dialog vertically centered (${centered.vertical}px off)`);
    assert.equal(centered.fits, true, 'dialog fits the desktop viewport');
    const viewport = page.viewport();
    await page.mouse.click(viewport.width - 5, viewport.height - 5);
    await waitDialogClosed();
    assert.equal(budgetCount(), 0, 'backdrop close creates no row');
    console.log('  ✓ dialog: Escape + backdrop close without saving; centered and fits viewport');

    // Validation: empty submit and bad thresholds show friendly alerts, no DB row.
    await clickButtonByText(null, 'Add budget');
    await waitDialogOpen();
    await clickButtonByText('dialog[open]', 'Create budget');
    await waitFor(() => Boolean(document.querySelector('dialog[open] [role="alert"]')));
    const emptyAlert = await page.$eval('dialog[open] [role="alert"]', (el) =>
      (el.textContent ?? '').trim(),
    );
    assert.ok(emptyAlert.includes('Enter a name'), `friendly empty-form copy: ${emptyAlert}`);
    assert.ok(!emptyAlert.includes('Too small'), 'no raw zod copy in dialog alert');
    assert.equal(budgetCount(), 0, 'invalid submit inserts no row');

    await fillInput(page, 'dialog[open] input[name="name"]', 'Total monthly');
    await fillInput(page, 'dialog[open] input[name="limitUsd"]', '100');
    await fillInput(page, 'dialog[open] input[name="thresholds"]', 'abc');
    await clickButtonByText('dialog[open]', 'Create budget');
    await waitFor(() =>
      (document.querySelector('dialog[open] [role="alert"]')?.textContent ?? '').includes(
        'thresholds',
      ),
    );
    const thresholdsAlert = await page.$eval('dialog[open] [role="alert"]', (el) =>
      (el.textContent ?? '').trim(),
    );
    assert.ok(
      thresholdsAlert.includes('Enter thresholds'),
      `thresholds validation copy: ${thresholdsAlert}`,
    );
    assert.equal(budgetCount(), 0, 'invalid thresholds insert no row');

    // Create Total monthly $100 with default thresholds 50, 80, 100.
    await fillInput(page, 'dialog[open] input[name="thresholds"]', '50, 80, 100');
    await clickButtonByText('dialog[open]', 'Create budget');
    await waitDialogClosed();
    await waitNotice('Saved “Total monthly”.');
    await waitCard('Total monthly', [
      'All spend · Monthly',
      'On track',
      '0%',
      '$100.00 remaining',
      'Next alert 50%',
      'Thresholds 50, 80, 100',
    ]);
    const totalCard = await cardInfo('Total monthly');
    assert.equal(totalCard.badgeText, 'On track');
    assert.ok(
      totalCard.badgeClass.includes('text-accent-strong'),
      `ok badge tone class: ${totalCard.badgeClass}`,
    );
    assert.equal(totalCard.hasProgress, true, 'budget card renders cg-progress-bar');
    assert.equal(totalCard.progressNow, '0', 'progress bar shows 0%');
    assert.deepEqual(
      totalCard.moneyTexts,
      ['$0.000000', '$100.00', '$100.00'],
      'card shows spent, limit and remaining via cg-money',
    );
    assert.equal(
      query(
        `select limit_micro_usd, array_to_string(thresholds, ','), scope, scope_ref is null, period, is_active from budgets where user_id = '${userId}' and name = 'Total monthly'`,
      )[0],
      '100000000|50,80,100|total|t|monthly|t',
      'Total monthly DB row matches contract',
    );
    const totalId = budgetId('Total monthly');
    assert.ok(totalId, 'Total monthly id present');
    assert.equal(budgetCount(), 1);
    console.log(
      '  ✓ validation alerts leave no row; Total monthly $100 created (DB exact: total, null ref, thresholds 50/80/100)',
    );

    // Seed total-scope spend: $30 active monthly ai_tool subscription + $50 openai usage today.
    await postApi(
      '/subscriptions',
      {
        name: 'QA Budget Sub',
        category: 'ai_tool',
        priceUsd: '30.00',
        billingCycle: 'monthly',
      },
      'create QA Budget Sub',
    );
    await postApi(
      '/usage',
      { provider: 'openai', model: 'qa-budget-openai', costUsd: '50.00' },
      'seed openai usage',
    );
    assert.equal(
      query(
        `select count(*) from subscriptions where user_id = '${userId}' and name = 'QA Budget Sub' and category = 'ai_tool' and price_micro_usd = 30000000 and is_active`,
      )[0],
      '1',
      'active $30 ai_tool subscription stored',
    );
    assert.equal(
      query(
        `select provider, (cost_usd * 1000000)::bigint from usage_transactions where user_id = '${userId}' and model = 'qa-budget-openai'`,
      )[0],
      'openai|50000000',
      'manual $50 openai usage stored',
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitCard('Total monthly', ['80%', 'Warning', '$20.00 remaining', 'Next alert 100%']);
    const totalWarning = await cardInfo('Total monthly');
    assert.equal(totalWarning.badgeText, 'Warning');
    assert.ok(
      totalWarning.badgeClass.includes('text-warn'),
      `warning badge tone class: ${totalWarning.badgeClass}`,
    );
    assert.equal(totalWarning.progressNow, '80');
    assert.deepEqual(
      totalWarning.moneyTexts,
      ['$80.00', '$100.00', '$20.00'],
      'total card shows $80.00 spent of $100.00 with $20.00 remaining',
    );
    console.log(
      '  ✓ reload: total $80/$100 80% Warning, $20 remaining, next alert 100% (usage + active sub)',
    );

    // Add provider weekly $10 budget (scopeRef visible) and category monthly $60 budget.
    await clickButtonByText(null, 'Add budget');
    await waitDialogOpen();
    await fillInput(page, 'dialog[open] input[name="name"]', 'OpenRouter weekly');
    await setSelect('dialog[open] select[name="scope"]', 'provider');
    await page.waitForSelector('dialog[open] select[name="scopeRef"]');
    await setSelect('dialog[open] select[name="scopeRef"]', 'openrouter');
    await setSelect('dialog[open] select[name="period"]', 'weekly');
    await fillInput(page, 'dialog[open] input[name="limitUsd"]', '10');
    await fillInput(page, 'dialog[open] input[name="thresholds"]', '50, 80');
    await clickButtonByText('dialog[open]', 'Create budget');
    await waitDialogClosed();
    await waitNotice('Saved “OpenRouter weekly”.');
    await waitCard('OpenRouter weekly', [
      'Provider · OpenRouter · Weekly',
      'On track',
      '0%',
      'Next alert 50%',
      'Thresholds 50, 80',
    ]);
    const providerFresh = await cardInfo('OpenRouter weekly');
    assert.deepEqual(providerFresh.moneyTexts, ['$0.000000', '$10.00', '$10.00']);
    assert.equal(
      query(
        `select scope, scope_ref, period, limit_micro_usd, array_to_string(thresholds, ','), is_active from budgets where user_id = '${userId}' and name = 'OpenRouter weekly'`,
      )[0],
      'provider|openrouter|weekly|10000000|50,80|t',
      'OpenRouter weekly DB row matches contract',
    );

    await clickButtonByText(null, 'Add budget');
    await waitDialogOpen();
    await fillInput(page, 'dialog[open] input[name="name"]', 'AI tools monthly');
    await setSelect('dialog[open] select[name="scope"]', 'category');
    await page.waitForSelector('dialog[open] select[name="scopeRef"]');
    assert.equal(
      await page.$eval('dialog[open] select[name="scopeRef"]', (el) => el.value),
      'ai_tool',
      'category default scopeRef is ai_tool',
    );
    await fillInput(page, 'dialog[open] input[name="limitUsd"]', '60');
    await fillInput(page, 'dialog[open] input[name="thresholds"]', '80');
    await clickButtonByText('dialog[open]', 'Create budget');
    await waitDialogClosed();
    await waitNotice('Saved “AI tools monthly”.');
    await waitCard('AI tools monthly', [
      'Category · AI tool · Monthly',
      '50%',
      'On track',
      '$30.00 remaining',
      'Next alert 80%',
      'Thresholds 80',
    ]);
    const categoryCard = await cardInfo('AI tools monthly');
    assert.deepEqual(
      categoryCard.moneyTexts,
      ['$30.00', '$60.00', '$30.00'],
      'category card counts the $30 active subscription against its $60 limit',
    );
    assert.equal(
      query(
        `select scope, scope_ref, period, limit_micro_usd, array_to_string(thresholds, ','), is_active from budgets where user_id = '${userId}' and name = 'AI tools monthly'`,
      )[0],
      'category|ai_tool|monthly|60000000|80|t',
      'AI tools monthly DB row matches contract',
    );
    console.log(
      '  ✓ provider weekly $10 (scopeRef select + DB scopeRef) + category monthly $60 $30/$60 50% On track',
    );

    // Seed $5 OpenRouter usage → provider 50% Warning, total $85 85% Warning.
    await postApi(
      '/usage',
      { provider: 'openrouter', model: 'qa-budget-openrouter', costUsd: '5.00' },
      'seed openrouter usage',
    );
    assert.equal(
      query(
        `select count(*) from usage_transactions where user_id = '${userId}' and provider = 'openrouter'`,
      )[0],
      '1',
      'manual $5 openrouter usage stored',
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitCard('OpenRouter weekly', ['50%', 'Warning', 'Next alert 80%']);
    const providerWarning = await cardInfo('OpenRouter weekly');
    assert.equal(providerWarning.badgeText, 'Warning');
    assert.ok(providerWarning.badgeClass.includes('text-warn'));
    assert.deepEqual(
      providerWarning.moneyTexts,
      ['$5.00', '$10.00', '$5.00'],
      'provider card shows $5.00 of $10.00',
    );
    await waitCard('Total monthly', ['85%', 'Warning', '$15.00 remaining', 'Next alert 100%']);
    assert.deepEqual(
      (await cardInfo('Total monthly')).moneyTexts,
      ['$85.00', '$100.00', '$15.00'],
      'total card shows $85.00 of $100.00',
    );
    console.log('  ✓ provider $5/$10 50% Warning (next 80%); total $85/$100 85% Warning');

    // Edit Total monthly: prefilled form, rename + limit $50 → 170% Over budget.
    await page.click('[aria-label="Edit Total monthly"]');
    await waitDialogOpen();
    await waitFor(() => {
      const dlg = document.querySelector('dialog[open]');
      if (!dlg) return false;
      const name = dlg.querySelector('input[name="name"]');
      const limit = dlg.querySelector('input[name="limitUsd"]');
      return Boolean(name && name.value === 'Total monthly' && limit && limit.value === '100');
    });
    const prefill = await page.evaluate(() => {
      const dlg = document.querySelector('dialog[open]');
      return {
        name: dlg.querySelector('input[name="name"]').value,
        scope: dlg.querySelector('select[name="scope"]').value,
        scopeRefAbsent: dlg.querySelector('select[name="scopeRef"]') === null,
        period: dlg.querySelector('select[name="period"]').value,
        limit: dlg.querySelector('input[name="limitUsd"]').value,
        thresholds: dlg.querySelector('input[name="thresholds"]').value,
        active: dlg.querySelector('input[name="isActive"]').checked,
      };
    });
    assert.deepEqual(prefill, {
      name: 'Total monthly',
      scope: 'total',
      scopeRefAbsent: true,
      period: 'monthly',
      limit: '100',
      thresholds: '50, 80, 100',
      active: true,
    });
    await fillInput(page, 'dialog[open] input[name="limitUsd"]', '50');
    await fillInput(page, 'dialog[open] input[name="name"]', 'Total hard cap');
    await clickButtonByText('dialog[open]', 'Save changes');
    await waitDialogClosed();
    await waitNotice('Saved “Total hard cap”.');
    await waitCard('Total hard cap', [
      '170%',
      'Over budget',
      '$35.00 over',
      'All thresholds crossed',
    ]);
    await waitNoCard('Total monthly');
    const overCard = await cardInfo('Total hard cap');
    assert.equal(overCard.badgeText, 'Over budget');
    assert.ok(
      overCard.badgeClass.includes('text-danger'),
      `over badge tone class: ${overCard.badgeClass}`,
    );
    assert.equal(overCard.progressNow, '100', 'progress bar caps at 100%');
    assert.deepEqual(
      overCard.moneyTexts,
      ['$85.00', '$50.00', '$35.00'],
      'edited total card shows $85.00 of $50.00 with $35.00 over',
    );
    assert.equal(
      query(
        `select name, limit_micro_usd, scope, scope_ref is null, period, array_to_string(thresholds, ',') from budgets where user_id = '${userId}' and id = '${totalId}'`,
      )[0],
      'Total hard cap|50000000|total|t|monthly|50,80,100',
      'edited total budget DB row',
    );
    console.log(
      '  ✓ edit prefilled (scopeRef absent) → Total hard cap $50: $85 170% Over budget, $35 over, DB proof',
    );

    // Edit AI tools monthly scope category → All spend (scopeRef disappears, DB scope total/null).
    await page.click('[aria-label="Edit AI tools monthly"]');
    await waitDialogOpen();
    await waitFor(() => {
      const dlg = document.querySelector('dialog[open]');
      return Boolean(dlg && dlg.querySelector('select[name="scope"]')?.value === 'category');
    });
    await setSelect('dialog[open] select[name="scope"]', 'total');
    await waitFor(() => !document.querySelector('dialog[open] select[name="scopeRef"]'));
    await clickButtonByText('dialog[open]', 'Save changes');
    await waitDialogClosed();
    await waitNotice('Saved “AI tools monthly”.');
    await waitCard('AI tools monthly', [
      'All spend · Monthly',
      '141.67%',
      'Over budget',
      '$25.00 over',
      'All thresholds crossed',
    ]);
    assert.deepEqual(
      (await cardInfo('AI tools monthly')).moneyTexts,
      ['$85.00', '$60.00', '$25.00'],
      'scope-switched card shows total spend $85.00 against its $60.00 limit',
    );
    assert.equal(
      query(
        `select scope, scope_ref is null, limit_micro_usd from budgets where user_id = '${userId}' and name = 'AI tools monthly'`,
      )[0],
      'total|t|60000000',
      'scope switch to total clears scope_ref in DB',
    );
    console.log(
      '  ✓ edit scope category → All spend: scopeRef select gone, $85/$60 141.67% Over budget, DB total + null ref',
    );

    // Toggle OpenRouter weekly inactive → neutral Inactive badge; reactivate → status badge.
    await page.click('[aria-label="Deactivate OpenRouter weekly"]');
    await waitNotice('Deactivated “OpenRouter weekly”.');
    await waitFor(() => {
      const btn = document.querySelector('[aria-label="Activate OpenRouter weekly"]');
      return Boolean(btn && !btn.disabled);
    });
    await waitCard('OpenRouter weekly', ['Inactive']);
    const inactiveCard = await cardInfo('OpenRouter weekly');
    assert.equal(inactiveCard.badgeText, 'Inactive');
    assert.ok(
      inactiveCard.badgeClass.includes('text-ink-2'),
      `neutral inactive badge class: ${inactiveCard.badgeClass}`,
    );
    assert.ok(!inactiveCard.text.includes('Warning'), 'inactive budget hides its status badge');
    assert.equal(
      query(
        `select is_active from budgets where user_id = '${userId}' and name = 'OpenRouter weekly'`,
      )[0],
      'f',
      'provider budget is inactive in DB',
    );
    await page.click('[aria-label="Activate OpenRouter weekly"]');
    await waitNotice('Reactivated “OpenRouter weekly”.');
    await waitFor(() => {
      const btn = document.querySelector('[aria-label="Deactivate OpenRouter weekly"]');
      return Boolean(btn && !btn.disabled);
    });
    await waitCard('OpenRouter weekly', ['Warning']);
    const reactivatedCard = await cardInfo('OpenRouter weekly');
    assert.equal(reactivatedCard.badgeText, 'Warning');
    assert.equal(
      query(
        `select is_active from budgets where user_id = '${userId}' and name = 'OpenRouter weekly'`,
      )[0],
      't',
      'provider budget reactivated in DB',
    );
    console.log(
      '  ✓ toggle: Deactivated → Inactive neutral badge + DB false; Reactivated → Warning + DB true',
    );

    // Alert history: seed an alert_events row for AI tools monthly → reload renders the row.
    const categoryId = budgetId('AI tools monthly');
    assert.ok(categoryId, 'AI tools monthly id present');
    const monthlyPeriodKey = new Date().toISOString().slice(0, 7);
    const [insertedAlertRow] = query(
      `insert into alert_events (budget_id, user_id, threshold_pct, period_key, message) values ('${categoryId}', '${userId}', 50, '${monthlyPeriodKey}', 'QA threshold alert') returning id, to_char(delivered_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    );
    const [seededAlertId, deliveredAt] = insertedAlertRow.split('|');
    assert.ok(seededAlertId, 'seeded alert_events row for AI tools monthly');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitCard('Alert history', [
      'AI tools monthly',
      '50%',
      monthlyPeriodKey,
      'QA threshold alert',
    ]);
    const alertRow = await page.evaluate(() => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === 'Alert history',
      );
      const row = card?.querySelector('tbody tr');
      const time = row?.querySelector('time');
      return {
        text: (row?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        datetime: time?.getAttribute('datetime') ?? '',
        timeText: (time?.textContent ?? '').trim(),
      };
    });
    assert.ok(alertRow.text.includes('AI tools monthly'), 'alert row shows joined budget name');
    assert.ok(alertRow.text.includes('50%'), 'alert row shows threshold');
    assert.ok(alertRow.text.includes(monthlyPeriodKey), 'alert row shows period key');
    assert.ok(alertRow.text.includes('QA threshold alert'), 'alert row shows message');
    assert.equal(
      alertRow.datetime,
      deliveredAt,
      'alert row time datetime is the delivered ISO timestamp',
    );
    assert.match(
      alertRow.timeText,
      /^[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}$/,
      `alert row shows formatted time: ${alertRow.timeText}`,
    );
    console.log(
      `  ✓ alert history row: AI tools monthly, 50%, ${monthlyPeriodKey}, message, formatted time ${alertRow.timeText}`,
    );

    // Delete AI tools monthly: Cancel keeps row + alerts; confirm removes card, alerts, DB cascade.
    await page.click('[aria-label="Delete AI tools monthly"]');
    await waitDialogOpen();
    const confirmText = await page.$eval('dialog[open]', (el) =>
      (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    assert.ok(confirmText.includes('AI tools monthly'), 'delete confirm names the budget');
    assert.ok(confirmText.includes('alert history'), 'delete confirm warns about alert history');
    await clickButtonByText('dialog[open]', 'Cancel');
    await waitDialogClosed();
    await waitCard('AI tools monthly', ['All spend · Monthly']);
    assert.equal(
      query(
        `select count(*) from budgets where user_id = '${userId}' and name = 'AI tools monthly'`,
      )[0],
      '1',
      'cancel delete keeps the budget row',
    );
    assert.equal(alertCount(), 1, 'cancel delete keeps alert rows');

    await page.click('[aria-label="Delete AI tools monthly"]');
    await waitDialogOpen();
    await clickButtonByText('dialog[open]', 'Delete budget');
    await waitDialogClosed();
    await waitNotice('Deleted “AI tools monthly”.');
    await waitNoCard('AI tools monthly');
    await waitCard('Alert history', ['No alerts yet']);
    await waitFor(() => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === 'Alert history',
      );
      return Boolean(card && !card.querySelector('tbody tr'));
    });
    assert.equal(
      query(
        `select count(*) from budgets where user_id = '${userId}' and name = 'AI tools monthly'`,
      )[0],
      '0',
      'confirmed delete removes the budget row',
    );
    assert.equal(alertCount(), 0, 'alert_events cascade-deleted with the budget');
    console.log(
      '  ✓ delete confirm: Cancel keeps row + alert; confirm drops card + alert row (No alerts yet) and DB cascade 0',
    );

    // Forced failure: budgets load fails → banner + Retry, no fake cards/empty state.
    interceptMode = 'fail-budgets-load';
    await page.goto(`${webUrl}/dashboard/budgets`, { waitUntil: 'domcontentloaded' });
    await waitFor(() =>
      (document.querySelector('main [role="alert"]')?.textContent ?? '').includes(
        'QA forced budget failure',
      ),
    );
    const failedBudgets = await page.evaluate(() => ({
      alertText: (document.querySelector('main [role="alert"]')?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim(),
      budgetCards: Array.from(document.querySelectorAll('cg-card')).filter(
        (c) => c.querySelector('h2')?.textContent?.trim() !== 'Alert history',
      ).length,
      bodyText: (document.body.textContent ?? '').replace(/\s+/g, ' '),
    }));
    assert.ok(failedBudgets.alertText.includes('Retry'), 'budgets error banner offers Retry');
    assert.equal(failedBudgets.budgetCards, 0, 'no fake budget cards on failed load');
    assert.ok(
      !failedBudgets.bodyText.includes('No budgets yet'),
      'no fake empty state on failed budgets load',
    );
    assert.ok(
      !failedBudgets.bodyText.includes('Total hard cap'),
      'budgets list hidden on failed load',
    );
    await waitCard('Alert history', ['No alerts yet']);
    interceptMode = null;
    await clickButtonByText('main [role="alert"]', 'Retry');
    await waitCard('Total hard cap', ['170%', 'Over budget', '$35.00 over']);
    await waitCard('OpenRouter weekly', ['Warning']);
    assert.equal(await page.$('[role="alert"]'), null, 'budgets error cleared after Retry');
    console.log(
      '  ✓ fail-budgets-load: API message + Retry, no fake cards/empty state; clear + Retry restores cards',
    );

    // Forced failure: alerts load fails → budgets still visible, inline error + Retry recovers row.
    const totalIdNow = budgetId('Total hard cap');
    assert.ok(totalIdNow, 'Total hard cap id present');
    const retryPeriodKey = new Date().toISOString().slice(0, 7);
    query(
      `insert into alert_events (budget_id, user_id, threshold_pct, period_key, message) values ('${totalIdNow}', '${userId}', 80, '${retryPeriodKey}', 'QA alerts retry row')`,
    );
    assert.equal(alertCount(), 1, 'seeded alert row for fail-alerts-load recovery');
    interceptMode = 'fail-alerts-load';
    await page.goto(`${webUrl}/dashboard/budgets`, { waitUntil: 'domcontentloaded' });
    await waitCard('Total hard cap', ['170%', 'Over budget', '$35.00 over']);
    await waitCard('OpenRouter weekly', ['Warning']);
    await waitCardAlert('Alert history', 'QA forced alerts failure');
    const alertsFailure = await page.evaluate(() => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === 'Alert history',
      );
      const alert = card?.querySelector('[role="alert"]');
      const retry = Array.from(card?.querySelectorAll('button') ?? []).find(
        (b) => (b.textContent ?? '').trim() === 'Retry',
      );
      return {
        alertText: (alert?.textContent ?? '').trim(),
        hasRetry: Boolean(retry),
        alertCount: document.querySelectorAll('[role="alert"]').length,
      };
    });
    assert.ok(alertsFailure.alertText.includes('QA forced alerts failure'));
    assert.equal(alertsFailure.hasRetry, true, 'alert history inline error offers Retry');
    assert.equal(alertsFailure.alertCount, 1, 'only the alert history inline error is shown');
    interceptMode = null;
    await clickCardButton('Alert history', 'Retry');
    await waitCard('Alert history', ['Total hard cap', 'QA alerts retry row']);
    await waitFor(() => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === 'Alert history',
      );
      return Boolean(card && !card.querySelector('[role="alert"]'));
    });
    console.log(
      '  ✓ fail-alerts-load: budgets stay visible + inline alert history error; Retry renders seeded row',
    );

    // Forced failure: status refresh fails once after create → card shows retryable status unavailable.
    await clickButtonByText(null, 'Add budget');
    await waitDialogOpen();
    await fillInput(page, 'dialog[open] input[name="name"]', 'QA Temp Budget');
    await fillInput(page, 'dialog[open] input[name="limitUsd"]', '25');
    interceptMode = 'fail-status-once';
    await clickButtonByText('dialog[open]', 'Create budget');
    await waitDialogClosed();
    await waitNotice('Saved “QA Temp Budget”.');
    await waitCard('QA Temp Budget', ['Status unavailable', 'Retry']);
    const tempCard = await cardInfo('QA Temp Budget');
    assert.equal(tempCard.hasProgress, false, 'status-unavailable card has no fake meter');
    assert.equal(
      query(
        `select count(*) from budgets where user_id = '${userId}' and name = 'QA Temp Budget'`,
      )[0],
      '1',
      'mutation persisted despite post-mutation status 500',
    );
    assert.equal(interceptMode, null, 'fail-status-once intercepted the post-mutation refresh');
    await clickCardButton('QA Temp Budget', 'Retry');
    // Total-scope default: $25 limit against the $85 total spend renders over budget.
    await waitCard('QA Temp Budget', [
      '340%',
      'Over budget',
      '$60.00 over',
      'All thresholds crossed',
    ]);
    assert.deepEqual(
      (await cardInfo('QA Temp Budget')).moneyTexts,
      ['$85.00', '$25.00', '$60.00'],
      'recovered temp budget card shows $85.00 of $25.00 with $60.00 over',
    );
    await waitFor(() => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === 'QA Temp Budget',
      );
      return Boolean(card && !(card.textContent ?? '').includes('Status unavailable'));
    });
    console.log(
      '  ✓ fail-status-once: create succeeds + notice, card shows Status unavailable — Retry; Retry renders status',
    );

    // Overview live budget card: first active budget with meter, badge, amounts, Manage link.
    await page.goto(`${webUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
    await waitCard('Budget', ['Total hard cap', 'Over budget', '170%', '$35.00 over']);
    const overviewBudget = await cardInfo('Budget');
    assert.equal(overviewBudget.hasProgress, true, 'Overview budget card renders cg-progress-bar');
    assert.equal(overviewBudget.progressNow, '100', 'Overview progress bar capped at 100%');
    assert.equal(overviewBudget.badgeText, 'Over budget');
    assert.ok(overviewBudget.badgeClass.includes('text-danger'));
    assert.deepEqual(
      overviewBudget.moneyTexts,
      ['$85.00', '$50.00', '$35.00'],
      'Overview card shows $85.00 of $50.00 with $35.00 over',
    );
    const manageLink = await page.evaluate(() => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === 'Budget',
      );
      const link = Array.from(card?.querySelectorAll('a') ?? []).find(
        (a) => (a.textContent ?? '').trim() === 'Manage',
      );
      return link ? { text: link.textContent.trim(), href: link.getAttribute('href') } : null;
    });
    assert.deepEqual(manageLink, { text: 'Manage', href: '/dashboard/budgets' });
    const overviewText = await page.evaluate(() =>
      (document.body.textContent ?? '').replace(/\s+/g, ' '),
    );
    assert.ok(!overviewText.includes('No budget yet'), 'active budget replaces No budget yet');
    assert.equal(await page.$('main [role="alert"]'), null, 'no Overview error alerts');
    console.log(
      '  ✓ Overview live budget card: Total hard cap, progress bar, Over budget badge, $85/$50 170% $35 over, Manage link',
    );

    // Mobile 375px: budgets no overflow, fixed bottom nav, dialog fits; Overview no overflow + card visible.
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(`${webUrl}/dashboard/budgets`, { waitUntil: 'domcontentloaded' });
    await waitCard('Total hard cap', ['Over budget']);
    await waitCard('Alert history', ['QA alerts retry row']);
    const mobileBudgets = await page.evaluate(() => {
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
        navBottom: navRect?.bottom ?? -1,
        innerHeight: window.innerHeight,
        overflowers,
      };
    });
    assert.ok(
      mobileBudgets.scrollWidth <= mobileBudgets.innerWidth,
      `budgets overflows horizontally at 375px (${mobileBudgets.scrollWidth} > ${mobileBudgets.innerWidth})`,
    );
    assert.deepEqual(mobileBudgets.overflowers, []);
    assert.equal(mobileBudgets.navVisible, true);
    assert.equal(mobileBudgets.navPosition, 'fixed');
    assert.ok(
      Math.abs(mobileBudgets.navBottom - mobileBudgets.innerHeight) <= 1,
      `mobile nav sits at viewport bottom (${mobileBudgets.navBottom} vs ${mobileBudgets.innerHeight})`,
    );
    await clickButtonByText(null, 'Add budget');
    await waitDialogOpen();
    const mobileDialog = await page.$eval('dialog[open]', (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    assert.ok(
      mobileDialog.left >= 0 && mobileDialog.right <= 375,
      `dialog fits 375px width: ${JSON.stringify(mobileDialog)}`,
    );
    assert.ok(
      mobileDialog.top >= 0 && mobileDialog.bottom <= 812,
      `dialog fits 812px height: ${JSON.stringify(mobileDialog)}`,
    );
    await clickButtonByText('dialog[open]', 'Cancel');
    await waitDialogClosed();

    await page.goto(`${webUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
    await waitCard('Budget', ['Total hard cap', 'Over budget']);
    const mobileOverview = await page.evaluate(() => {
      const card = Array.from(document.querySelectorAll('cg-card')).find(
        (c) => c.querySelector('h2')?.textContent?.trim() === 'Budget',
      );
      card?.scrollIntoView({ block: 'center' });
      const rect = card?.getBoundingClientRect();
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
        cardInViewport: Boolean(
          rect &&
          rect.width > 0 &&
          rect.height > 0 &&
          rect.left >= 0 &&
          rect.right <= window.innerWidth + 1 &&
          rect.top >= 0 &&
          rect.bottom <= window.innerHeight + 1,
        ),
        hasProgress: Boolean(card?.querySelector('cg-progress-bar [role="progressbar"]')),
        overflowers,
      };
    });
    assert.ok(
      mobileOverview.scrollWidth <= mobileOverview.innerWidth,
      `Overview overflows horizontally at 375px (${mobileOverview.scrollWidth} > ${mobileOverview.innerWidth})`,
    );
    assert.deepEqual(mobileOverview.overflowers, []);
    assert.equal(mobileOverview.cardInViewport, true, 'Overview budget card visible at 375px');
    assert.equal(mobileOverview.hasProgress, true, 'Overview budget card keeps its progress bar');
    await page.setViewport({ width: 1280, height: 800 });
    console.log(
      '  ✓ mobile 375px: budgets no overflow + fixed bottom nav + dialog fits; Overview no overflow + budget card visible',
    );

    sweep.assertClean();
    console.log('  ✓ console clean (only allowed 500s)');
  } finally {
    await page.close();
    await context.close();
    query(`delete from alert_events where user_id = '${userId}'`);
    query(`delete from budgets where user_id = '${userId}'`);
    query(`delete from subscriptions where user_id = '${userId}'`);
    query(`delete from usage_transactions where user_id = '${userId}'`);
    query(`delete from users where id = '${userId}'`);
    assert.equal(
      query(`select count(*) from users where id = '${userId}'`)[0],
      '0',
      'QA user deleted',
    );
    for (const table of ['budgets', 'subscriptions', 'usage_transactions', 'alert_events']) {
      assert.equal(
        query(`select count(*) from ${table} where user_id = '${userId}'`)[0],
        '0',
        `QA user ${table} rows cleaned`,
      );
    }
    console.log(
      '  ✓ cleanup deletes QA user and all budgets/subscriptions/usage/alert_events rows',
    );
  }
}
