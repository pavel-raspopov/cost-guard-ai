import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerQaUser } from '../lib/auth-flow.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase2-usage';

const API_KEY = ['sk', 'or', 'v1', 'qa-usage-key'].join('-');
const CSV_HEADER =
  'occurred_at,provider,model,source,tokens_prompt,tokens_completion,cost_usd,note';

function addIsoDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function parseCsvLine(line) {
  const fields = [];
  let value = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          value += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        value += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(value);
      value = '';
    } else {
      value += ch;
    }
  }
  fields.push(value);
  return fields;
}

export async function run({ root, apiUrl, webUrl, stub }) {
  const { userId, email, password } = await registerQaUser(apiUrl, webUrl);
  const query = (q) => sql(root, q);

  try {
    const shared = await import(pathToFileURL(join(root, 'libs/shared/dist/index.js')).href);

    const loginRes = await fetch(`${apiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Origin: webUrl },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginRes.status, 200);
    const rawCookies = loginRes.headers.getSetCookie?.() ?? [loginRes.headers.get('set-cookie') ?? ''];
    const cookie = rawCookies.map((c) => c.split(';')[0]).find((c) => c.startsWith('cg_token='));
    assert.ok(cookie, 'login sets cg_token cookie');

    const writeHeaders = { 'content-type': 'application/json', Origin: webUrl, Cookie: cookie };
    const getWithCookie = (path) => fetch(`${apiUrl}${path}`, { headers: { Cookie: cookie } });
    const countUserRows = () =>
      Number(query(`select count(*) from usage_transactions where user_id = '${userId}'`)[0]);

    // 1. Manual create + DB proof (dedupe_hash null, exact numeric USD).
    let today = todayUtc();
    const note = '=SUM(A1), "quoted"';
    const createRes = await fetch(`${apiUrl}/usage`, {
      method: 'POST',
      headers: writeHeaders,
      body: JSON.stringify({
        provider: 'openai',
        model: 'gpt-qa',
        costUsd: '1.250000',
        occurredAt: today,
        note,
      }),
    });
    assert.equal(createRes.status, 201, `manual create returned HTTP ${createRes.status}`);
    const createRaw = await createRes.json();
    const created = shared.usageEntryResponseSchema.parse(createRaw);
    const manual = created.transaction;
    assert.equal(manual.costMicroUsd, 1_250_000);
    assert.equal(manual.source, 'manual');
    assert.equal(manual.connectionId, null);
    assert.equal(manual.provider, 'openai');
    assert.equal(manual.model, 'gpt-qa');
    assert.equal(manual.note, note);
    assert.equal(manual.tokensPrompt, 0);
    assert.equal(manual.tokensCompletion, 0);
    assert.equal(manual.occurredAt, `${today}T12:00:00.000Z`);
    assert.equal('dedupeHash' in createRaw.transaction, false);

    const [dbRow] = query(
      `select dedupe_hash is null, cost_usd, source, connection_id is null, user_id from usage_transactions where id = '${manual.id}'`,
    );
    assert.ok(dbRow, 'manual usage row exists');
    const [dedupeNull, dbCost, dbSource, dbNoConnection, dbUserId] = dbRow.split('|');
    assert.equal(dedupeNull, 't');
    assert.equal(dbCost, '1.250000');
    assert.equal(dbSource, 'manual');
    assert.equal(dbNoConnection, 't');
    assert.equal(dbUserId, userId);
    console.log('  ✓ POST /usage creates a manual entry (parsed contract + exact DB row)');

    // 2. Unhappy paths: api_sync rejected, $0 rejected, nothing inserted.
    const badSourceRes = await fetch(`${apiUrl}/usage`, {
      method: 'POST',
      headers: writeHeaders,
      body: JSON.stringify({
        provider: 'openai',
        model: 'gpt-qa',
        costUsd: '1.000000',
        source: 'api_sync',
        occurredAt: today,
      }),
    });
    await badSourceRes.text();
    assert.equal(badSourceRes.status, 400, 'source=api_sync returns 400');
    assert.equal(countUserRows(), 1, 'rejected source inserts no row');

    const zeroCostRes = await fetch(`${apiUrl}/usage`, {
      method: 'POST',
      headers: writeHeaders,
      body: JSON.stringify({
        provider: 'openai',
        model: 'gpt-qa',
        costUsd: '0',
        occurredAt: today,
      }),
    });
    await zeroCostRes.text();
    assert.equal(zeroCostRes.status, 400, 'costUsd 0 returns 400');
    assert.equal(countUserRows(), 1, 'zero-cost entry inserts no row');
    console.log('  ✓ POST /usage rejects source=api_sync and $0 with 400, no rows added');

    // 3. List + filters + bad range.
    today = todayUtc();
    const listRes = await getWithCookie(`/usage?from=${today}&to=${today}`);
    assert.equal(listRes.status, 200);
    const list = shared.usageListResponseSchema.parse(await listRes.json());
    assert.equal(list.total, 1);
    assert.equal(list.total, list.transactions.length);
    assert.equal(list.transactions[0].id, manual.id);
    assert.equal(list.transactions[0].costMicroUsd, 1_250_000);

    const filteredRes = await getWithCookie(
      `/usage?from=${today}&to=${today}&provider=openai&source=manual`,
    );
    assert.equal(filteredRes.status, 200);
    const filtered = shared.usageListResponseSchema.parse(await filteredRes.json());
    assert.equal(filtered.total, 1);
    assert.equal(filtered.transactions[0].id, manual.id);

    const badRangeRes = await getWithCookie('/usage?from=2026-12-31&to=2026-12-01');
    await badRangeRes.text();
    assert.equal(badRangeRes.status, 400, 'from > to returns 400');

    const badCalendarRangeRes = await getWithCookie('/usage?from=2026-02-30&to=2026-03-01');
    await badCalendarRangeRes.text();
    assert.equal(badCalendarRangeRes.status, 400, 'impossible calendar date returns 400');

    const badManualDateRes = await fetch(`${apiUrl}/usage`, {
      method: 'POST',
      headers: writeHeaders,
      body: JSON.stringify({
        provider: 'openai',
        model: 'gpt-qa',
        costUsd: '1.00',
        occurredAt: '2026-02-30',
      }),
    });
    await badManualDateRes.text();
    assert.equal(badManualDateRes.status, 400, 'manual entry with impossible date returns 400');
    assert.equal(countUserRows(), 1, 'rejected manual date inserts no row');
    console.log(
      '  ✓ GET /usage lists the manual entry, honors filters, rejects bad ranges/dates',
    );

    // 4. Sync idempotency + aggregates (manual + initial $10 sync).
    stub.reset();
    stub.set({ usage: 10, status: 200 });
    const connectionRes = await fetch(`${apiUrl}/connections`, {
      method: 'POST',
      headers: writeHeaders,
      body: JSON.stringify({
        provider: 'openrouter',
        label: 'QA usage key',
        apiKey: API_KEY,
      }),
    });
    assert.equal(connectionRes.status, 201, `connection create returned HTTP ${connectionRes.status}`);
    const { connection } = await connectionRes.json();
    assert.ok(connection?.id, 'connection id returned');
    assert.equal(countUserRows(), 2, 'manual + initial api_sync rows');

    const syncConnection = async () => {
      const res = await fetch(`${apiUrl}/connections/${connection.id}/sync`, {
        method: 'POST',
        headers: { Origin: webUrl, Cookie: cookie },
      });
      await res.text();
      assert.equal(res.status, 200, `sync returned HTTP ${res.status}`);
    };

    await syncConnection();
    await syncConnection();
    assert.equal(countUserRows(), 2, 'unchanged re-syncs add no rows');

    const fetchAggregates = async () => {
      const to = todayUtc();
      const from = addIsoDays(to, -29);
      const res = await getWithCookie(`/usage/aggregates?from=${from}&to=${to}`);
      assert.equal(res.status, 200);
      return {
        from,
        to,
        aggregates: shared.usageAggregatesResponseSchema.parse(await res.json()),
      };
    };

    const first = await fetchAggregates();
    const agg1 = first.aggregates;
    assert.deepEqual(agg1.range, { from: first.from, to: first.to, timezone: 'UTC' });
    assert.equal(agg1.totals.costMicroUsd, 11_250_000);
    assert.equal(agg1.totals.transactions, 2);
    assert.equal(agg1.totals.tokensPrompt, 0);
    assert.equal(agg1.totals.tokensCompletion, 0);
    assert.equal(agg1.byModel.length, 2);
    assert.deepEqual(
      agg1.byModel.find((b) => b.model === 'gpt-qa'),
      { model: 'gpt-qa', provider: 'openai', costMicroUsd: 1_250_000, transactions: 1 },
    );
    assert.deepEqual(
      agg1.byModel.find((b) => b.provider === 'openrouter' && b.model === null),
      { model: null, provider: 'openrouter', costMicroUsd: 10_000_000, transactions: 1 },
    );
    assert.equal(
      agg1.byProvider.reduce((sum, b) => sum + b.costMicroUsd, 0),
      agg1.totals.costMicroUsd,
    );
    assert.deepEqual(
      agg1.byProvider.find((b) => b.provider === 'openai'),
      { provider: 'openai', costMicroUsd: 1_250_000, transactions: 1 },
    );
    assert.deepEqual(
      agg1.byProvider.find((b) => b.provider === 'openrouter'),
      { provider: 'openrouter', costMicroUsd: 10_000_000, transactions: 1 },
    );
    assert.deepEqual(
      agg1.byDay.find((b) => b.date === first.to),
      { date: first.to, costMicroUsd: 11_250_000, transactions: 2 },
    );
    console.log(
      '  ✓ unchanged syncs add nothing; aggregates = manual + $10 by day/model/provider',
    );

    // 5. Positive delta sync ($2.50), then unchanged re-sync.
    stub.set({ usage: 12.5 });
    await syncConnection();
    const second = await fetchAggregates();
    assert.equal(second.aggregates.totals.costMicroUsd, 13_750_000);
    assert.equal(second.aggregates.totals.transactions, 3);
    await syncConnection();
    const third = await fetchAggregates();
    assert.equal(third.aggregates.totals.costMicroUsd, 13_750_000);
    assert.equal(third.aggregates.totals.transactions, 3);
    assert.equal(
      query(
        `select count(*) from usage_transactions where user_id = '${userId}' and source = 'api_sync'`,
      )[0],
      '2',
    );
    assert.equal(countUserRows(), 3);
    console.log('  ✓ $2.50 delta sync adds exactly one row; re-run stays at $13.75 / 3 rows');

    // 6. CSV export: headers, formula guard, quoting, exact rows.
    today = todayUtc();
    const from = addIsoDays(today, -29);
    const csvRes = await getWithCookie(`/usage/export.csv?from=${from}&to=${today}`);
    assert.equal(csvRes.status, 200);
    const csv = await csvRes.text();
    assert.ok(
      (csvRes.headers.get('content-type') ?? '').startsWith('text/csv'),
      `content-type is text/csv (got ${csvRes.headers.get('content-type')})`,
    );
    const disposition = csvRes.headers.get('content-disposition') ?? '';
    assert.ok(
      disposition.includes(
        `attachment; filename="costguard-usage-${from}-to-${today}.csv"`,
      ),
      `content-disposition has attachment filename (got ${disposition})`,
    );
    assert.ok(csv.startsWith(`${CSV_HEADER}\r\n`), 'CSV starts with the header row');
    assert.ok(csv.includes(`'=SUM(A1)`), 'CSV applies the formula guard');
    assert.ok(csv.includes(`""quoted""`), 'CSV quotes the note cell');
    assert.ok(
      csv.includes(`"'=SUM(A1), ""quoted"""`),
      'CSV contains the fully quoted/guarded note cell',
    );

    const lines = csv.split('\r\n');
    assert.equal(lines.at(-1), '', 'CSV ends with CRLF');
    const rows = lines.slice(0, -1).map(parseCsvLine);
    assert.equal(rows.length, 4, 'CSV has 1 header + 3 data lines');
    assert.deepEqual(rows[0], CSV_HEADER.split(','));
    const dataRows = rows.slice(1);

    const manualRows = dataRows.filter((r) => r[3] === 'manual');
    assert.equal(manualRows.length, 1);
    assert.deepEqual(manualRows[0], [
      manual.occurredAt,
      'openai',
      'gpt-qa',
      'manual',
      '0',
      '0',
      '1.250000',
      `'=SUM(A1), "quoted"`,
    ]);

    const syncRows = dataRows.filter((r) => r[3] === 'api_sync');
    assert.equal(syncRows.length, 2);
    for (const row of syncRows) {
      assert.equal(row[1], 'openrouter');
      assert.equal(row[2], '', 'api_sync rows have an empty model column');
      assert.equal(row[4], '0');
      assert.equal(row[5], '0');
      assert.equal(row[7], '', 'api_sync rows have an empty note column');
    }
    assert.deepEqual(syncRows.map((r) => r[6]).sort(), ['10.000000', '2.500000']);
    console.log(
      '  ✓ GET /usage/export.csv returns attachment CSV with guarded note and 3 data rows',
    );
  } finally {
    query(`delete from users where id = '${userId}'`);
    assert.equal(
      query(`select count(*) from users where id = '${userId}'`)[0],
      '0',
      'QA user deleted',
    );
    assert.equal(
      query(`select count(*) from provider_connections where user_id = '${userId}'`)[0],
      '0',
      'QA user connections cascade-deleted',
    );
    assert.equal(
      query(`select count(*) from usage_transactions where user_id = '${userId}'`)[0],
      '0',
      'QA user usage transactions cascade-deleted',
    );
    console.log('  ✓ cleanup cascade-deletes the QA user, connection, and usage rows');
  }
}
