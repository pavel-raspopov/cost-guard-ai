import assert from 'node:assert/strict';
import { fillInput, registerQaUser } from '../lib/auth-flow.mjs';
import { attachConsoleSweep } from '../lib/console-sweep.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase2-connections';

const API_KEY = ['sk', 'or', 'v1', 'qa-fixture-key'].join('-');
const BAD_KEY = ['sk', 'or', 'v1', 'qa-bad-key'].join('-');
const LABEL = 'QA OpenRouter key';

export async function run({ browser, root, apiUrl, webUrl, stub }) {
  const { userId, email, password } = await registerQaUser(apiUrl, webUrl);
  stub.reset();

  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const sweep = attachConsoleSweep(page, { allowStatuses: [401, 422] });
  const query = (q) => sql(root, q);
  const waitText = (text) =>
    page.waitForFunction((t) => (document.body.textContent ?? '').includes(t), {}, text);

  try {
    // Login through the real form, then open Settings.
    await page.goto(`${webUrl}/login`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[name="email"]');
    await fillInput(page, 'input[name="email"]', email);
    await fillInput(page, 'input[name="password"]', password);
    await Promise.all([
      page.waitForFunction(() => location.pathname === '/dashboard'),
      page.click('button[type="submit"]'),
    ]);

    await page.goto(`${webUrl}/dashboard/settings`, { waitUntil: 'domcontentloaded' });
    await waitText('No provider connections yet');
    assert.ok(await page.$('input[name="label"]'));
    assert.ok(await page.$('input[name="apiKey"]'));
    console.log('  ✓ Settings loads connections: empty state + add form');

    // Add a connection; the API must call OpenRouter with the decrypted key.
    stub.set({ usage: 12.5, status: 200 });
    await fillInput(page, 'input[name="label"]', LABEL);
    await fillInput(page, 'input[name="apiKey"]', API_KEY);
    await page.click('button[type="submit"]');
    await waitText('Connected');
    await waitText(LABEL);
    assert.equal(stub.state.lastAuth, `Bearer ${API_KEY}`);
    assert.equal(await page.$eval('input[name="apiKey"]', (el) => el.value), '');
    console.log('  ✓ add connection runs first sync with the decrypted key');

    const [connectionId, encryptedKey, snapshot, synced] = query(
      `select id, encrypted_api_key, last_snapshot_usage, last_synced_at is not null from provider_connections where user_id = '${userId}'`,
    )[0].split('|');
    assert.ok(connectionId, 'connection row exists');
    assert.match(encryptedKey, /^v1\./);
    assert.ok(!encryptedKey.includes(API_KEY), 'plaintext key is not stored');
    assert.equal(snapshot, '12.500000');
    assert.equal(synced, 't');
    const txCount = query(
      `select count(*) from usage_transactions where connection_id = '${connectionId}' and source = 'api_sync'`,
    )[0];
    assert.equal(txCount, '1');
    const firstCost = query(
      `select cost_usd from usage_transactions where connection_id = '${connectionId}'`,
    )[0];
    assert.equal(firstCost, '12.500000');
    console.log('  ✓ encrypted key at rest + one initial usage_transaction row');

    // Reload persists the session and connection.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitText(LABEL);
    console.log('  ✓ reload keeps the connection visible');

    // Sync now with increased usage adds one delta transaction.
    stub.set({ usage: 15 });
    await page.click('button::-p-text(Sync now)');
    await waitText('Synced — added $2.50.');
    const txCountAfterDelta = query(
      `select count(*) from usage_transactions where connection_id = '${connectionId}'`,
    )[0];
    assert.equal(txCountAfterDelta, '2');
    const [snapshot2, deltaCost] = [
      query(`select last_snapshot_usage from provider_connections where id = '${connectionId}'`)[0],
      query(
        `select cost_usd from usage_transactions where connection_id = '${connectionId}' order by created_at desc limit 1`,
      )[0],
    ];
    assert.equal(snapshot2, '15.000000');
    assert.equal(deltaCost, '2.500000');
    console.log('  ✓ Sync now inserts exactly the positive delta (+$2.50)');

    // Re-run with unchanged usage: idempotent, no duplicate row.
    await page.click('button::-p-text(Sync now)');
    await waitText('Up to date — no new usage.');
    const txCountUnchanged = query(
      `select count(*) from usage_transactions where connection_id = '${connectionId}'`,
    )[0];
    assert.equal(txCountUnchanged, '2');
    console.log('  ✓ unchanged re-sync is idempotent');

    // Unhappy path: OpenRouter rejects the key → 422 message, nothing stored.
    stub.set({ status: 401 });
    await fillInput(page, 'input[name="label"]', 'QA bad key');
    await fillInput(page, 'input[name="apiKey"]', BAD_KEY);
    await page.click('button[type="submit"]');
    await page.waitForFunction(
      () =>
        (document.querySelector('[role="alert"]')?.textContent ?? '').includes(
          'OpenRouter rejected the API key',
        ),
    );
    assert.equal(await page.$eval('input[name="apiKey"]', (el) => el.value), BAD_KEY);
    const storedAfterBad = query(
      `select count(*) from provider_connections where user_id = '${userId}'`,
    )[0];
    assert.equal(storedAfterBad, '1');
    console.log('  ✓ rejected key shows the API message and stores no connection');

    // Delete via the session-cookie API (foreign-key history preserved).
    const deleteStatus = await page.evaluate(
      async ({ base, id }) => {
        const res = await fetch(`${base}/connections/${id}`, {
          method: 'DELETE',
          credentials: 'include',
        });
        return res.status;
      },
      { base: apiUrl, id: connectionId },
    );
    assert.equal(deleteStatus, 204);
    assert.equal(
      query(`select count(*) from provider_connections where user_id = '${userId}'`)[0],
      '0',
    );
    assert.equal(
      query(
        `select count(*) from usage_transactions where user_id = '${userId}' and connection_id is null`,
      )[0],
      '2',
    );
    console.log('  ✓ DELETE removes the connection and keeps usage history');

    sweep.assertClean();
    console.log('  ✓ console clean (expected 401/422 excluded)');
  } finally {
    await page.close();
    await context.close();
    query(`delete from users where id = '${userId}'`);
  }
}
