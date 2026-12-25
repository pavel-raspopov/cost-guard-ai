import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerQaUser } from '../lib/auth-flow.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase3-subscriptions';

const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';

async function loginCookie(apiUrl, webUrl, email, password) {
  const res = await fetch(`${apiUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: webUrl },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `login returned HTTP ${res.status}`);
  const rawCookies = res.headers.getSetCookie?.() ?? [res.headers.get('set-cookie') ?? ''];
  const cookie = rawCookies.map((c) => c.split(';')[0]).find((c) => c.startsWith('cg_token='));
  assert.ok(cookie, 'login sets cg_token cookie');
  return cookie;
}

export async function run({ root, apiUrl, webUrl }) {
  const { userId, email, password } = await registerQaUser(apiUrl, webUrl);
  let secondUserId = null;
  const query = (q) => sql(root, q);

  try {
    const shared = await import(pathToFileURL(join(root, 'libs/shared/dist/index.js')).href);

    const cookie = await loginCookie(apiUrl, webUrl, email, password);
    const writeHeaders = {
      'content-type': 'application/json',
      Origin: webUrl,
      Cookie: cookie,
    };
    const getSub = (path, authCookie = cookie) =>
      fetch(`${apiUrl}${path}`, { headers: { Cookie: authCookie } });
    const countUserRows = () =>
      Number(query(`select count(*) from subscriptions where user_id = '${userId}'`));

    // 1. Empty list + zero rollup parsed through the built shared schemas.
    const emptyListRes = await getSub('/subscriptions');
    assert.equal(emptyListRes.status, 200);
    const emptyList = shared.subscriptionListResponseSchema.parse(await emptyListRes.json());
    assert.deepEqual(emptyList, { subscriptions: [] });

    const emptyRollupRes = await getSub('/subscriptions/rollup');
    assert.equal(emptyRollupRes.status, 200);
    const emptyRollup = shared.subscriptionRollupResponseSchema.parse(await emptyRollupRes.json());
    assert.deepEqual(emptyRollup, {
      monthlyTotalMicroUsd: 0,
      activeCount: 0,
      byCategory: [],
    });
    console.log('  ✓ empty GET /subscriptions and /subscriptions/rollup parse via shared schemas');

    // 2. Unauthenticated + invalid create bodies rejected, nothing inserted.
    const unauthRes = await fetch(`${apiUrl}/subscriptions`);
    await unauthRes.text();
    assert.equal(unauthRes.status, 401, 'unauthenticated GET /subscriptions returns 401');

    const postSub = (body) =>
      fetch(`${apiUrl}/subscriptions`, {
        method: 'POST',
        headers: writeHeaders,
        body: JSON.stringify(body),
      });
    const invalidBodies = [
      {
        label: 'empty name',
        body: { name: '', category: 'ai_tool', priceUsd: '1.00', billingCycle: 'monthly' },
      },
      {
        label: 'zero price',
        body: { name: 'Zero Price', category: 'ai_tool', priceUsd: '0', billingCycle: 'monthly' },
      },
      {
        label: 'bad category',
        body: { name: 'Bad Cat', category: 'nope', priceUsd: '1.00', billingCycle: 'monthly' },
      },
      {
        label: 'impossible date',
        body: {
          name: 'Bad Date',
          category: 'ai_tool',
          priceUsd: '1.00',
          billingCycle: 'monthly',
          nextRenewalAt: '2026-02-30',
        },
      },
    ];
    for (const { label, body } of invalidBodies) {
      const res = await postSub(body);
      await res.text();
      assert.equal(res.status, 400, `create with ${label} returns 400`);
    }
    assert.equal(countUserRows(), 0, 'rejected creates insert no rows');
    console.log('  ✓ 401 unauthenticated; invalid create bodies return 400 with no rows inserted');

    // 3. Create 4 subscriptions (exact µUSD, monthly normalization, defaults, DB proof).
    const createSub = async (body, expected) => {
      const res = await postSub(body);
      assert.equal(res.status, 201, `create ${expected} returned HTTP ${res.status}`);
      return shared.subscriptionResponseSchema.parse(await res.json()).subscription;
    };

    const cursor = await createSub(
      {
        name: '  Cursor Pro  ',
        vendor: 'Anysphere',
        category: 'ai_tool',
        priceUsd: '20.00',
        billingCycle: 'monthly',
      },
      'Cursor Pro',
    );
    assert.equal(cursor.name, 'Cursor Pro');
    assert.equal(cursor.vendor, 'Anysphere');
    assert.equal(cursor.category, 'ai_tool');
    assert.equal(cursor.priceMicroUsd, 20_000_000);
    assert.equal(cursor.monthlyMicroUsd, 20_000_000);
    assert.equal(cursor.currency, 'usd');
    assert.equal(cursor.billingCycle, 'monthly');
    assert.equal(cursor.nextRenewalAt, null);
    assert.equal(cursor.isActive, true);

    const annual = await createSub(
      {
        name: 'Annual SaaS',
        category: 'saas',
        priceUsd: '120.00',
        billingCycle: 'yearly',
        nextRenewalAt: '2027-01-06',
      },
      'Annual SaaS',
    );
    assert.equal(annual.name, 'Annual SaaS');
    assert.equal(annual.vendor, null);
    assert.equal(annual.category, 'saas');
    assert.equal(annual.priceMicroUsd, 120_000_000);
    assert.equal(annual.monthlyMicroUsd, 10_000_000);
    assert.equal(annual.currency, 'usd');
    assert.equal(annual.billingCycle, 'yearly');
    assert.equal(annual.nextRenewalAt, '2027-01-06T12:00:00.000Z');
    assert.equal(annual.isActive, true);

    const weekly = await createSub(
      {
        name: 'Weekly Host',
        category: 'hosting',
        priceUsd: '12.00',
        billingCycle: 'weekly',
      },
      'Weekly Host',
    );
    assert.equal(weekly.vendor, null);
    assert.equal(weekly.category, 'hosting');
    assert.equal(weekly.priceMicroUsd, 12_000_000);
    assert.equal(weekly.monthlyMicroUsd, 52_000_000);
    assert.equal(weekly.nextRenewalAt, null);
    assert.equal(weekly.currency, 'usd');
    assert.equal(weekly.isActive, true);

    const oldTool = await createSub(
      {
        name: 'Old Tool',
        category: 'other',
        priceUsd: '5.00',
        billingCycle: 'monthly',
        isActive: false,
      },
      'Old Tool',
    );
    assert.equal(oldTool.vendor, null);
    assert.equal(oldTool.category, 'other');
    assert.equal(oldTool.priceMicroUsd, 5_000_000);
    assert.equal(oldTool.monthlyMicroUsd, 5_000_000);
    assert.equal(oldTool.currency, 'usd');
    assert.equal(oldTool.isActive, false);

    const [cursorRow] = query(
      `select name, price_micro_usd, vendor, is_active from subscriptions where id = '${cursor.id}'`,
    );
    assert.equal(cursorRow, 'Cursor Pro|20000000|Anysphere|t');
    console.log(
      '  ✓ POST /subscriptions creates 4 rows with exact µUSD, monthly normalization, defaults + DB proof',
    );

    // 4. List: 4 rows, active first, DB UTC noon proof for date-only renewal.
    const listRes = await getSub('/subscriptions');
    assert.equal(listRes.status, 200);
    const list = shared.subscriptionListResponseSchema.parse(await listRes.json());
    assert.equal(list.subscriptions.length, 4);
    assert.deepEqual(
      new Set(list.subscriptions.map((s) => s.id)),
      new Set([cursor.id, annual.id, weekly.id, oldTool.id]),
    );
    assert.deepEqual(
      list.subscriptions.map((s) => s.isActive),
      [true, true, true, false],
      'list orders active rows first and the inactive row last',
    );
    assert.equal(list.subscriptions.at(-1).id, oldTool.id);
    assert.equal(
      query(
        `select to_char(next_renewal_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') from subscriptions where id = '${annual.id}'`,
      )[0],
      '2027-01-06T12:00:00',
    );
    assert.equal(
      query(`select next_renewal_at is null from subscriptions where id = '${cursor.id}'`)[0],
      't',
    );
    console.log('  ✓ GET /subscriptions lists 4 rows active-first; DB stores renewal at noon UTC');

    // 5. Rollup exact (active only, byCategory sorted by monthly desc).
    const rollupRes = await getSub('/subscriptions/rollup');
    assert.equal(rollupRes.status, 200);
    const rollup = shared.subscriptionRollupResponseSchema.parse(await rollupRes.json());
    assert.deepEqual(rollup, {
      monthlyTotalMicroUsd: 82_000_000,
      activeCount: 3,
      byCategory: [
        { category: 'hosting', count: 1, monthlyMicroUsd: 52_000_000 },
        { category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 },
        { category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 },
      ],
    });
    console.log('  ✓ GET /subscriptions/rollup = 82_000_000 µUSD/mo across 3 active rows');

    // 5b. Unique name per user (case-insensitive): duplicate creates -> 409, nothing inserted.
    for (const name of ['Cursor Pro', '  cursor pro  ', 'ANNUAL SAAS']) {
      const res = await postSub({
        name,
        category: 'ai_tool',
        priceUsd: '1.00',
        billingCycle: 'monthly',
      });
      const body = await res.json();
      assert.equal(res.status, 409, `duplicate create "${name}" returns 409`);
      assert.equal(body.message, 'A subscription with this name already exists');
    }
    assert.equal(countUserRows(), 4, 'duplicate creates insert no rows');
    console.log(
      '  ✓ duplicate names (case-insensitive, trimmed) return 409 with message, no rows inserted',
    );

    // 6. GET :id, unknown UUID -> 404, malformed id -> 400.
    const getOneRes = await getSub(`/subscriptions/${cursor.id}`);
    assert.equal(getOneRes.status, 200);
    const one = shared.subscriptionResponseSchema.parse(await getOneRes.json());
    assert.deepEqual(one.subscription, cursor);

    const unknownGetRes = await getSub(`/subscriptions/${UNKNOWN_UUID}`);
    await unknownGetRes.text();
    assert.equal(unknownGetRes.status, 404, 'GET unknown UUID returns 404');

    const malformedGetRes = await getSub('/subscriptions/not-a-uuid');
    await malformedGetRes.text();
    assert.equal(malformedGetRes.status, 400, 'GET malformed id returns 400');
    console.log('  ✓ GET /subscriptions/:id parsed; unknown UUID 404; malformed id 400');

    // 7. PATCH partial: rename/clear renewal/price, rollup updates, invalid patches.
    const patchSub = (id, body, authCookie = cookie) =>
      fetch(`${apiUrl}/subscriptions/${id}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          Origin: webUrl,
          Cookie: authCookie,
        },
        body: JSON.stringify(body),
      });

    const renameRes = await patchSub(cursor.id, {
      name: '  Renamed Cursor  ',
      nextRenewalAt: null,
      priceUsd: '25.00',
    });
    assert.equal(renameRes.status, 200);
    const renamed = shared.subscriptionResponseSchema.parse(await renameRes.json()).subscription;
    assert.equal(renamed.id, cursor.id);
    assert.equal(renamed.name, 'Renamed Cursor');
    assert.equal(renamed.priceMicroUsd, 25_000_000);
    assert.equal(renamed.monthlyMicroUsd, 25_000_000);
    assert.equal(renamed.nextRenewalAt, null);
    assert.equal(renamed.vendor, 'Anysphere');
    assert.equal(renamed.category, 'ai_tool');
    assert.equal(renamed.billingCycle, 'monthly');
    assert.equal(renamed.currency, 'usd');
    assert.equal(renamed.isActive, true);
    assert.equal(renamed.createdAt, cursor.createdAt);
    assert.equal(
      query(
        `select name, price_micro_usd, next_renewal_at is null, updated_at >= created_at from subscriptions where id = '${cursor.id}'`,
      )[0],
      'Renamed Cursor|25000000|t|t',
    );

    const rollup87Res = await getSub('/subscriptions/rollup');
    assert.equal(rollup87Res.status, 200);
    const rollup87 = shared.subscriptionRollupResponseSchema.parse(await rollup87Res.json());
    assert.deepEqual(rollup87, {
      monthlyTotalMicroUsd: 87_000_000,
      activeCount: 3,
      byCategory: [
        { category: 'hosting', count: 1, monthlyMicroUsd: 52_000_000 },
        { category: 'ai_tool', count: 1, monthlyMicroUsd: 25_000_000 },
        { category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 },
      ],
    });

    for (const [label, body] of [
      ['empty patch', {}],
      ['zero price', { priceUsd: '0' }],
      ['invalid date', { nextRenewalAt: '2026-02-30' }],
    ]) {
      const res = await patchSub(cursor.id, body);
      await res.text();
      assert.equal(res.status, 400, `PATCH with ${label} returns 400`);
    }

    const deactivateRes = await patchSub(weekly.id, { isActive: false });
    assert.equal(deactivateRes.status, 200);
    const deactivated = shared.subscriptionResponseSchema.parse(
      await deactivateRes.json(),
    ).subscription;
    assert.equal(deactivated.isActive, false);
    assert.equal(deactivated.name, 'Weekly Host');
    assert.equal(deactivated.priceMicroUsd, 12_000_000);
    assert.equal(deactivated.monthlyMicroUsd, 52_000_000);
    assert.equal(deactivated.billingCycle, 'weekly');
    assert.equal(deactivated.category, 'hosting');

    const rollup35Res = await getSub('/subscriptions/rollup');
    assert.equal(rollup35Res.status, 200);
    const rollup35 = shared.subscriptionRollupResponseSchema.parse(await rollup35Res.json());
    assert.deepEqual(rollup35, {
      monthlyTotalMicroUsd: 35_000_000,
      activeCount: 2,
      byCategory: [
        { category: 'ai_tool', count: 1, monthlyMicroUsd: 25_000_000 },
        { category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 },
      ],
    });

    const unknownPatchRes = await patchSub(UNKNOWN_UUID, { name: 'Nope' });
    await unknownPatchRes.text();
    assert.equal(unknownPatchRes.status, 404, 'PATCH unknown UUID returns 404');

    const renameConflictRes = await patchSub(weekly.id, { name: '  annual saas  ' });
    const renameConflictBody = await renameConflictRes.json();
    assert.equal(renameConflictRes.status, 409, 'PATCH rename to an existing name returns 409');
    assert.equal(renameConflictBody.message, 'A subscription with this name already exists');
    assert.equal(
      query(`select name from subscriptions where id = '${weekly.id}'`)[0],
      'Weekly Host',
      'conflicting rename left the row unchanged',
    );
    const sameNamePatchRes = await patchSub(weekly.id, { name: 'Weekly Host' });
    assert.equal(sameNamePatchRes.status, 200, 'PATCH keeping the same name is not a conflict');
    await sameNamePatchRes.json();
    console.log(
      '  ✓ PATCH partial rename/price/renewal + deactivate; rollup 87M -> 35M; invalid patches 400; unknown 404; rename conflict 409',
    );

    // 8. Ownership: second user cannot read/update/delete first user's rows.
    const second = await registerQaUser(apiUrl, webUrl);
    secondUserId = second.userId;
    const secondCookie = await loginCookie(apiUrl, webUrl, second.email, second.password);

    const foreignGetRes = await getSub(`/subscriptions/${cursor.id}`, secondCookie);
    await foreignGetRes.text();
    assert.equal(foreignGetRes.status, 404, 'foreign GET returns 404');

    const foreignPatchRes = await patchSub(cursor.id, { name: 'Hijacked' }, secondCookie);
    await foreignPatchRes.text();
    assert.equal(foreignPatchRes.status, 404, 'foreign PATCH returns 404');

    const foreignDeleteRes = await fetch(`${apiUrl}/subscriptions/${cursor.id}`, {
      method: 'DELETE',
      headers: { Origin: webUrl, Cookie: secondCookie },
    });
    await foreignDeleteRes.text();
    assert.equal(foreignDeleteRes.status, 404, 'foreign DELETE returns 404');

    const secondListRes = await getSub('/subscriptions', secondCookie);
    assert.equal(secondListRes.status, 200);
    assert.deepEqual(shared.subscriptionListResponseSchema.parse(await secondListRes.json()), {
      subscriptions: [],
    });
    const secondRollupRes = await getSub('/subscriptions/rollup', secondCookie);
    assert.equal(secondRollupRes.status, 200);
    assert.deepEqual(shared.subscriptionRollupResponseSchema.parse(await secondRollupRes.json()), {
      monthlyTotalMicroUsd: 0,
      activeCount: 0,
      byCategory: [],
    });

    const ownerCheckRes = await getSub(`/subscriptions/${cursor.id}`);
    assert.equal(ownerCheckRes.status, 200);
    const ownerCheck = shared.subscriptionResponseSchema.parse(await ownerCheckRes.json());
    assert.equal(ownerCheck.subscription.name, 'Renamed Cursor');

    // Another user may use the same subscription name — uniqueness is per user.
    const secondCreateRes = await fetch(`${apiUrl}/subscriptions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Origin: webUrl, Cookie: secondCookie },
      body: JSON.stringify({
        name: 'Cursor Pro',
        category: 'ai_tool',
        priceUsd: '20.00',
        billingCycle: 'monthly',
      }),
    });
    assert.equal(secondCreateRes.status, 201, 'same name for another user is allowed');
    const secondCreated = shared.subscriptionResponseSchema.parse(
      await secondCreateRes.json(),
    ).subscription;
    assert.equal(secondCreated.name, 'Cursor Pro');
    console.log(
      '  ✓ ownership: second user gets 404 on foreign GET/PATCH/DELETE, empty list + zero rollup; same name allowed per user',
    );

    // 9. DELETE: 204 empty body, row gone, repeat/GET 404, list + rollup updated.
    const deleteRes = await fetch(`${apiUrl}/subscriptions/${annual.id}`, {
      method: 'DELETE',
      headers: { Origin: webUrl, Cookie: cookie },
    });
    const deleteBody = await deleteRes.text();
    assert.equal(deleteRes.status, 204, `DELETE returned HTTP ${deleteRes.status}`);
    assert.equal(deleteBody, '', '204 response body is empty');
    assert.equal(
      query(`select count(*) from subscriptions where id = '${annual.id}'`)[0],
      '0',
      'deleted subscription row is gone',
    );

    const repeatDeleteRes = await fetch(`${apiUrl}/subscriptions/${annual.id}`, {
      method: 'DELETE',
      headers: { Origin: webUrl, Cookie: cookie },
    });
    await repeatDeleteRes.text();
    assert.equal(repeatDeleteRes.status, 404, 'repeat DELETE returns 404');

    const deletedGetRes = await getSub(`/subscriptions/${annual.id}`);
    await deletedGetRes.text();
    assert.equal(deletedGetRes.status, 404, 'GET after DELETE returns 404');

    const listAfterDeleteRes = await getSub('/subscriptions');
    assert.equal(listAfterDeleteRes.status, 200);
    const listAfterDelete = shared.subscriptionListResponseSchema.parse(
      await listAfterDeleteRes.json(),
    );
    assert.equal(listAfterDelete.subscriptions.length, 3);
    assert.deepEqual(
      new Set(listAfterDelete.subscriptions.map((s) => s.id)),
      new Set([cursor.id, weekly.id, oldTool.id]),
    );
    assert.deepEqual(
      listAfterDelete.subscriptions.map((s) => s.isActive),
      [true, false, false],
    );

    const rollupAfterDeleteRes = await getSub('/subscriptions/rollup');
    assert.equal(rollupAfterDeleteRes.status, 200);
    assert.deepEqual(
      shared.subscriptionRollupResponseSchema.parse(await rollupAfterDeleteRes.json()),
      {
        monthlyTotalMicroUsd: 25_000_000,
        activeCount: 1,
        byCategory: [{ category: 'ai_tool', count: 1, monthlyMicroUsd: 25_000_000 }],
      },
    );
    console.log(
      '  ✓ DELETE returns 204 empty; row gone; repeat/GET 404; list 3 rows; rollup 25M / 1 active',
    );
  } finally {
    const userIds = [userId, secondUserId].filter(Boolean);
    for (const id of userIds) query(`delete from users where id = '${id}'`);
    for (const id of userIds) {
      assert.equal(
        query(`select count(*) from users where id = '${id}'`)[0],
        '0',
        'QA user deleted',
      );
      assert.equal(
        query(`select count(*) from subscriptions where user_id = '${id}'`)[0],
        '0',
        'QA user subscriptions cascade-deleted',
      );
    }
    console.log('  ✓ cleanup cascade-deletes QA user(s) and their subscription rows');
  }
}
