import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerQaUser } from '../lib/auth-flow.mjs';
import { sql } from '../lib/psql.mjs';

export const name = 'phase4-budgets';

const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';

function parseIsoDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addIsoDays(day, days) {
  const date = parseIsoDay(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isoWeekKey(day) {
  const date = parseIsoDay(day);
  const weekday = date.getUTCDay() || 7;
  const thursday = new Date(date.getTime());
  thursday.setUTCDate(date.getUTCDate() + 4 - weekday);
  const isoYear = thursday.getUTCFullYear();
  const yearStart = Date.UTC(isoYear, 0, 1);
  const week = Math.ceil(((thursday.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

function expectedPeriods(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const [y, m] = day.split('-').map(Number);
  const monthStart = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
  const nextMonth = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const monthEnd = addIsoDays(nextMonth, -1);
  const date = parseIsoDay(day);
  const weekday = date.getUTCDay() || 7;
  const weekStart = addIsoDays(day, 1 - weekday);
  const weekEnd = addIsoDays(weekStart, 6);
  return {
    monthly: {
      periodKey: day.slice(0, 7),
      periodStart: monthStart,
      periodEnd: monthEnd,
    },
    weekly: {
      periodKey: isoWeekKey(day),
      periodStart: weekStart,
      periodEnd: weekEnd,
    },
  };
}

function assertIsoTimestamp(value, label) {
  assert.equal(typeof value, 'string', `${label} is a string`);
  assert.match(
    value,
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    `${label} is UTC ISO datetime`,
  );
  assert.equal(new Date(value).toISOString(), value, `${label} round-trips as ISO`);
}

function expectedPct(spentMicroUsd, limitMicroUsd) {
  return Math.round((spentMicroUsd / limitMicroUsd) * 10_000) / 100;
}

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

  const countRows = (table, id, column = 'user_id') =>
    Number(query(`select count(*) from ${table} where ${column} = '${id}'`)[0]);

  const cleanUserData = (id) => {
    query(`delete from alert_events where user_id = '${id}'`);
    query(`delete from budgets where user_id = '${id}'`);
    query(`delete from subscriptions where user_id = '${id}'`);
    query(`delete from usage_transactions where user_id = '${id}'`);
  };

  try {
    // 1. Clean any prior rows for this QA user, then login through the API.
    cleanUserData(userId);
    for (const table of ['budgets', 'subscriptions', 'usage_transactions', 'alert_events']) {
      assert.equal(countRows(table, userId), 0, `QA user starts with no ${table} rows`);
    }
    const shared = await import(pathToFileURL(join(root, 'libs/shared/dist/index.js')).href);

    const cookie = await loginCookie(apiUrl, webUrl, email, password);
    const writeHeaders = {
      'content-type': 'application/json',
      Origin: webUrl,
      Cookie: cookie,
    };
    const getPath = (path, authCookie = cookie) =>
      fetch(`${apiUrl}${path}`, { headers: { Cookie: authCookie } });
    const postBudget = (body, authCookie = cookie) =>
      fetch(`${apiUrl}/budgets`, {
        method: 'POST',
        headers: { ...writeHeaders, Cookie: authCookie },
        body: JSON.stringify(body),
      });
    const patchBudget = (id, body, authCookie = cookie) =>
      fetch(`${apiUrl}/budgets/${id}`, {
        method: 'PATCH',
        headers: { ...writeHeaders, Cookie: authCookie },
        body: JSON.stringify(body),
      });
    const deleteBudget = (id, authCookie = cookie) =>
      fetch(`${apiUrl}/budgets/${id}`, {
        method: 'DELETE',
        headers: { Origin: webUrl, Cookie: authCookie },
      });

    // 2. Empty list and status parsed through the built shared schemas.
    const emptyListRes = await getPath('/budgets');
    assert.equal(emptyListRes.status, 200);
    const emptyList = shared.budgetListResponseSchema.parse(await emptyListRes.json());
    assert.deepEqual(emptyList, { budgets: [] });

    const emptyStatusRes = await getPath('/budgets/status');
    assert.equal(emptyStatusRes.status, 200);
    const emptyStatus = shared.budgetStatusListResponseSchema.parse(await emptyStatusRes.json());
    assert.equal(emptyStatus.timezone, 'UTC');
    assert.deepEqual(emptyStatus.budgets, []);
    assertIsoTimestamp(emptyStatus.generatedAt, 'empty status generatedAt');
    console.log('  ✓ empty GET /budgets and /budgets/status parse via shared schemas');

    // 3. Unauthenticated + invalid create bodies rejected, nothing inserted.
    const unauthCases = [
      ['GET /budgets', () => fetch(`${apiUrl}/budgets`)],
      ['GET /budgets/status', () => fetch(`${apiUrl}/budgets/status`)],
      ['GET /budgets/:id', () => fetch(`${apiUrl}/budgets/${UNKNOWN_UUID}`)],
      [
        'POST /budgets',
        () =>
          fetch(`${apiUrl}/budgets`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', Origin: webUrl },
            body: JSON.stringify({
              name: 'Unauth',
              scope: 'total',
              period: 'monthly',
              limitUsd: '10.00',
            }),
          }),
      ],
      [
        'PATCH /budgets/:id',
        () =>
          fetch(`${apiUrl}/budgets/${UNKNOWN_UUID}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', Origin: webUrl },
            body: JSON.stringify({ name: 'Unauth' }),
          }),
      ],
      [
        'DELETE /budgets/:id',
        () =>
          fetch(`${apiUrl}/budgets/${UNKNOWN_UUID}`, {
            method: 'DELETE',
            headers: { Origin: webUrl },
          }),
      ],
    ];
    for (const [label, send] of unauthCases) {
      const res = await send();
      await res.text();
      assert.equal(res.status, 401, `unauthenticated ${label} returns 401`);
    }

    const validBase = { name: 'Invalid', period: 'monthly', limitUsd: '10.00' };
    const invalidBodies = [
      ['total with scopeRef', { ...validBase, scope: 'total', scopeRef: 'openrouter' }],
      ['provider without scopeRef', { ...validBase, scope: 'provider' }],
      ['provider with unknown ref', { ...validBase, scope: 'provider', scopeRef: 'nope' }],
      ['category with provider ref', { ...validBase, scope: 'category', scopeRef: 'openrouter' }],
      ['category without scopeRef', { ...validBase, scope: 'category' }],
      ['limitUsd zero', { ...validBase, scope: 'total', limitUsd: '0' }],
      ['limitUsd too many decimals', { ...validBase, scope: 'total', limitUsd: '1.2345678' }],
      ['empty thresholds', { ...validBase, scope: 'total', thresholds: [] }],
      ['duplicate thresholds', { ...validBase, scope: 'total', thresholds: [50, 50] }],
      ['threshold above 100', { ...validBase, scope: 'total', thresholds: [50, 101] }],
      ['threshold zero', { ...validBase, scope: 'total', thresholds: [0, 50] }],
      ['bad scope', { ...validBase, scope: 'team' }],
      ['bad period', { ...validBase, scope: 'total', period: 'daily' }],
      ['empty name', { ...validBase, scope: 'total', name: '   ' }],
      ['bad isActive type', { ...validBase, scope: 'total', isActive: 'yes' }],
    ];
    for (const [label, body] of invalidBodies) {
      const res = await postBudget(body);
      await res.text();
      assert.equal(res.status, 400, `POST budget with ${label} returns 400`);
    }
    assert.equal(countRows('budgets', userId), 0, 'rejected creates insert no budget rows');
    console.log(
      '  ✓ 401 unauthenticated on all 6 routes; invalid create bodies return 400, no rows inserted',
    );

    // 4. Create 4 budgets: defaults, sorted thresholds, exact µUSD, DB proof.
    const createBudget = async (body, label) => {
      const res = await postBudget(body);
      assert.equal(res.status, 201, `create ${label} returned HTTP ${res.status}`);
      return shared.budgetResponseSchema.parse(await res.json()).budget;
    };

    const totalMonthly = await createBudget(
      {
        name: 'Total monthly',
        scope: 'total',
        period: 'monthly',
        limitUsd: '100.00',
      },
      'Total monthly',
    );
    assert.equal(totalMonthly.name, 'Total monthly');
    assert.equal(totalMonthly.scope, 'total');
    assert.equal(totalMonthly.scopeRef, null);
    assert.equal(totalMonthly.period, 'monthly');
    assert.equal(totalMonthly.limitMicroUsd, 100_000_000);
    assert.deepEqual(totalMonthly.thresholds, [50, 80, 100]);
    assert.equal(totalMonthly.isActive, true);
    assertIsoTimestamp(totalMonthly.createdAt, 'totalMonthly.createdAt');
    assertIsoTimestamp(totalMonthly.updatedAt, 'totalMonthly.updatedAt');

    const openRouterWeekly = await createBudget(
      {
        name: 'OpenRouter weekly',
        scope: 'provider',
        scopeRef: 'openrouter',
        period: 'weekly',
        limitUsd: '10.00',
        thresholds: [80, 50],
      },
      'OpenRouter weekly',
    );
    assert.equal(openRouterWeekly.name, 'OpenRouter weekly');
    assert.equal(openRouterWeekly.scope, 'provider');
    assert.equal(openRouterWeekly.scopeRef, 'openrouter');
    assert.equal(openRouterWeekly.period, 'weekly');
    assert.equal(openRouterWeekly.limitMicroUsd, 10_000_000);
    assert.deepEqual(openRouterWeekly.thresholds, [50, 80]);
    assert.equal(openRouterWeekly.isActive, true);

    assert.equal(
      query(
        `select limit_micro_usd, scope_ref is null, array_to_string(thresholds, ','), is_active from budgets where id = '${totalMonthly.id}'`,
      )[0],
      '100000000|t|50,80,100|t',
      'total budget DB row matches contract',
    );
    assert.equal(
      query(
        `select scope, scope_ref, period, limit_micro_usd, array_to_string(thresholds, ','), is_active from budgets where id = '${openRouterWeekly.id}'`,
      )[0],
      'provider|openrouter|weekly|10000000|50,80|t',
      'provider budget DB row matches contract',
    );

    const aiToolsMonthly = await createBudget(
      {
        name: 'AI tools monthly',
        scope: 'category',
        scopeRef: 'ai_tool',
        period: 'monthly',
        limitUsd: '30.00',
      },
      'AI tools monthly',
    );
    assert.equal(aiToolsMonthly.scope, 'category');
    assert.equal(aiToolsMonthly.scopeRef, 'ai_tool');
    assert.equal(aiToolsMonthly.period, 'monthly');
    assert.equal(aiToolsMonthly.limitMicroUsd, 30_000_000);
    assert.deepEqual(aiToolsMonthly.thresholds, [50, 80, 100]);
    assert.equal(aiToolsMonthly.isActive, true);

    const inactiveTotal = await createBudget(
      {
        name: 'Inactive total',
        scope: 'total',
        period: 'weekly',
        limitUsd: '20.00',
        isActive: false,
      },
      'Inactive total',
    );
    assert.equal(inactiveTotal.scope, 'total');
    assert.equal(inactiveTotal.scopeRef, null);
    assert.equal(inactiveTotal.period, 'weekly');
    assert.equal(inactiveTotal.limitMicroUsd, 20_000_000);
    assert.deepEqual(inactiveTotal.thresholds, [50, 80, 100]);
    assert.equal(inactiveTotal.isActive, false);
    assert.equal(countRows('budgets', userId), 4, '4 budgets stored');

    const listRes = await getPath('/budgets');
    assert.equal(listRes.status, 200);
    const list = shared.budgetListResponseSchema.parse(await listRes.json());
    assert.equal(list.budgets.length, 4);
    assert.deepEqual(
      new Set(list.budgets.map((b) => b.id)),
      new Set([totalMonthly.id, openRouterWeekly.id, aiToolsMonthly.id, inactiveTotal.id]),
    );
    assert.deepEqual(
      list.budgets.map((b) => b.isActive),
      [true, true, true, false],
      'list orders active rows first and the inactive row last',
    );
    assert.equal(list.budgets.at(-1).id, inactiveTotal.id);
    const listById = new Map(list.budgets.map((b) => [b.id, b]));
    assert.deepEqual(listById.get(totalMonthly.id), totalMonthly);
    assert.deepEqual(listById.get(openRouterWeekly.id), openRouterWeekly);
    assert.deepEqual(listById.get(aiToolsMonthly.id), aiToolsMonthly);
    assert.deepEqual(listById.get(inactiveTotal.id), inactiveTotal);

    const getOneRes = await getPath(`/budgets/${totalMonthly.id}`);
    assert.equal(getOneRes.status, 200);
    const one = shared.budgetResponseSchema.parse(await getOneRes.json());
    assert.deepEqual(one.budget, totalMonthly);

    const unknownGetRes = await getPath(`/budgets/${UNKNOWN_UUID}`);
    await unknownGetRes.text();
    assert.equal(unknownGetRes.status, 404, 'GET unknown budget UUID returns 404');

    const malformedGetRes = await getPath('/budgets/not-a-uuid');
    await malformedGetRes.text();
    assert.equal(malformedGetRes.status, 400, 'GET malformed budget id returns 400');
    console.log(
      '  ✓ POST /budgets creates 4 rows (defaults, sorted thresholds, exact µUSD) + DB proof',
    );
    console.log(
      '  ✓ GET /budgets lists active-first; GET /budgets/:id parsed; unknown 404; malformed 400',
    );

    // 5. Seed usage + subscriptions through the public API.
    const postUsage = (body) =>
      fetch(`${apiUrl}/usage`, {
        method: 'POST',
        headers: writeHeaders,
        body: JSON.stringify(body),
      });
    const postSub = (body) =>
      fetch(`${apiUrl}/subscriptions`, {
        method: 'POST',
        headers: writeHeaders,
        body: JSON.stringify(body),
      });

    const openrouterUsageRes = await postUsage({
      provider: 'openrouter',
      model: 'qa-openrouter',
      costUsd: '9.00',
    });
    assert.equal(openrouterUsageRes.status, 201);
    const openrouterUsage = shared.usageEntryResponseSchema.parse(
      await openrouterUsageRes.json(),
    ).transaction;
    assert.equal(openrouterUsage.provider, 'openrouter');
    assert.equal(openrouterUsage.costMicroUsd, 9_000_000);
    assert.equal(openrouterUsage.source, 'manual');
    assert.ok(
      Math.abs(Date.now() - Date.parse(openrouterUsage.occurredAt)) < 120_000,
      'manual usage occurredAt defaults to now',
    );

    const openaiUsageRes = await postUsage({
      provider: 'openai',
      model: 'qa-openai',
      costUsd: '3.00',
    });
    assert.equal(openaiUsageRes.status, 201);
    const openaiUsage = shared.usageEntryResponseSchema.parse(
      await openaiUsageRes.json(),
    ).transaction;
    assert.equal(openaiUsage.provider, 'openai');
    assert.equal(openaiUsage.costMicroUsd, 3_000_000);
    assert.equal(openaiUsage.source, 'manual');

    const createSub = async (body, label) => {
      const res = await postSub(body);
      assert.equal(res.status, 201, `create subscription ${label} returned HTTP ${res.status}`);
      return shared.subscriptionResponseSchema.parse(await res.json()).subscription;
    };

    const aiToolSub = await createSub(
      {
        name: 'QA AI Tool',
        category: 'ai_tool',
        priceUsd: '20.00',
        billingCycle: 'monthly',
      },
      'QA AI Tool',
    );
    assert.equal(aiToolSub.priceMicroUsd, 20_000_000);
    assert.equal(aiToolSub.monthlyMicroUsd, 20_000_000);
    assert.equal(aiToolSub.isActive, true);

    const saasYearlySub = await createSub(
      {
        name: 'QA SaaS Yearly',
        category: 'saas',
        priceUsd: '120.00',
        billingCycle: 'yearly',
      },
      'QA SaaS Yearly',
    );
    assert.equal(saasYearlySub.priceMicroUsd, 120_000_000);
    assert.equal(saasYearlySub.monthlyMicroUsd, 10_000_000);
    assert.equal(saasYearlySub.isActive, true);

    const inactiveAiToolSub = await createSub(
      {
        name: 'QA Inactive AI Tool',
        category: 'ai_tool',
        priceUsd: '99.00',
        billingCycle: 'monthly',
        isActive: false,
      },
      'QA Inactive AI Tool',
    );
    assert.equal(inactiveAiToolSub.priceMicroUsd, 99_000_000);
    assert.equal(inactiveAiToolSub.monthlyMicroUsd, 99_000_000);
    assert.equal(inactiveAiToolSub.isActive, false);

    assert.equal(countRows('usage_transactions', userId), 2, '2 usage rows stored');
    assert.equal(countRows('subscriptions', userId), 3, '3 subscription rows stored');
    assert.equal(
      query(`select count(*) from subscriptions where user_id = '${userId}' and is_active`)[0],
      '2',
      '2 active subscriptions stored',
    );
    console.log(
      '  ✓ seeded $9 openrouter + $3 openai usage and $20/$120yr active + $99 inactive subs',
    );

    // 6. GET /budgets/status: exact period/spend/thresholds/pct/status.
    const expected = expectedPeriods();
    const openrouterSpent = 9_000_000;
    const openaiSpent = 3_000_000;
    const usageTotal = openrouterSpent + openaiSpent;
    const aiToolMonthlySpent = 20_000_000;
    const saasMonthlySpent = 10_000_000;
    const totalMonthlySpent = usageTotal + aiToolMonthlySpent + saasMonthlySpent;
    assert.equal(totalMonthlySpent, 42_000_000);
    const aiToolWeeklyNormalized = shared.toPeriodMicroUsd(20_000_000, 'monthly', 'weekly');
    const saasWeeklyNormalized = shared.toPeriodMicroUsd(120_000_000, 'yearly', 'weekly');
    assert.equal(aiToolWeeklyNormalized, 4_615_385);
    assert.equal(saasWeeklyNormalized, 2_307_692);
    const totalWeeklySpent = usageTotal + aiToolWeeklyNormalized + saasWeeklyNormalized;
    assert.equal(totalWeeklySpent, 18_923_077);

    const assertStatus = (status, budget, expectedPeriod, fields) => {
      assert.ok(status, `status for ${budget.name} present`);
      assert.deepEqual(status.budget, budget);
      assert.equal(status.periodKey, expectedPeriod.periodKey);
      assert.equal(status.periodStart, expectedPeriod.periodStart);
      assert.equal(status.periodEnd, expectedPeriod.periodEnd);
      assert.equal(status.spentMicroUsd, fields.spentMicroUsd);
      assert.equal(status.remainingMicroUsd, fields.remainingMicroUsd);
      assert.equal(status.pctUsed, fields.pctUsed);
      assert.deepEqual(status.thresholdsCrossed, fields.thresholdsCrossed);
      assert.equal(status.nextThresholdPct, fields.nextThresholdPct);
      assert.equal(status.status, fields.status);
    };

    const statusRes = await getPath('/budgets/status');
    assert.equal(statusRes.status, 200);
    const statusEnvelope = shared.budgetStatusListResponseSchema.parse(await statusRes.json());
    assert.equal(statusEnvelope.timezone, 'UTC');
    assertIsoTimestamp(statusEnvelope.generatedAt, 'status generatedAt');
    assert.equal(statusEnvelope.budgets.length, 4);
    assert.deepEqual(
      statusEnvelope.budgets.map((s) => s.budget.isActive),
      [true, true, true, false],
      'status orders active budgets first and the inactive budget last',
    );
    assert.equal(statusEnvelope.budgets.at(-1).budget.id, inactiveTotal.id);
    assert.deepEqual(
      new Set(statusEnvelope.budgets.slice(0, 3).map((s) => s.budget.id)),
      new Set([totalMonthly.id, openRouterWeekly.id, aiToolsMonthly.id]),
    );
    const statusById = new Map(statusEnvelope.budgets.map((s) => [s.budget.id, s]));

    assertStatus(statusById.get(totalMonthly.id), totalMonthly, expected.monthly, {
      spentMicroUsd: totalMonthlySpent,
      remainingMicroUsd: 100_000_000 - totalMonthlySpent,
      pctUsed: 42,
      thresholdsCrossed: [],
      nextThresholdPct: 50,
      status: 'ok',
    });
    assertStatus(statusById.get(openRouterWeekly.id), openRouterWeekly, expected.weekly, {
      spentMicroUsd: openrouterSpent,
      remainingMicroUsd: 1_000_000,
      pctUsed: 90,
      thresholdsCrossed: [50, 80],
      nextThresholdPct: null,
      status: 'warning',
    });
    assertStatus(statusById.get(aiToolsMonthly.id), aiToolsMonthly, expected.monthly, {
      spentMicroUsd: aiToolMonthlySpent,
      remainingMicroUsd: 10_000_000,
      pctUsed: 66.67,
      thresholdsCrossed: [50],
      nextThresholdPct: 80,
      status: 'warning',
    });
    assertStatus(statusById.get(inactiveTotal.id), inactiveTotal, expected.weekly, {
      spentMicroUsd: totalWeeklySpent,
      remainingMicroUsd: 20_000_000 - totalWeeklySpent,
      pctUsed: expectedPct(totalWeeklySpent, 20_000_000),
      thresholdsCrossed: [50, 80],
      nextThresholdPct: 100,
      status: 'warning',
    });
    assert.equal(statusById.get(inactiveTotal.id).pctUsed, 94.62);
    assert.equal(statusById.get(inactiveTotal.id).budget.isActive, false);

    // Over-budget status + negative remaining, then exact 100% boundary.
    const overBudget = await createBudget(
      {
        name: 'Over OpenRouter weekly',
        scope: 'provider',
        scopeRef: 'openrouter',
        period: 'weekly',
        limitUsd: '5.00',
      },
      'Over OpenRouter weekly',
    );
    assert.deepEqual(overBudget.thresholds, [50, 80, 100]);

    const overStatusRes = await getPath('/budgets/status');
    assert.equal(overStatusRes.status, 200);
    const overEnvelope = shared.budgetStatusListResponseSchema.parse(await overStatusRes.json());
    assert.equal(overEnvelope.budgets.length, 5);
    assert.equal(overEnvelope.budgets.at(-1).budget.id, inactiveTotal.id);
    const overStatus = overEnvelope.budgets.find((s) => s.budget.id === overBudget.id);
    assertStatus(overStatus, overBudget, expected.weekly, {
      spentMicroUsd: 9_000_000,
      remainingMicroUsd: -4_000_000,
      pctUsed: 180,
      thresholdsCrossed: [50, 80, 100],
      nextThresholdPct: null,
      status: 'over',
    });
    assert.ok(overStatus.remainingMicroUsd < 0, 'over status has negative remaining');

    const boundaryRes = await patchBudget(overBudget.id, { limitUsd: '9.00' });
    assert.equal(boundaryRes.status, 200);
    const boundaryBudget = shared.budgetResponseSchema.parse(await boundaryRes.json()).budget;
    assert.equal(boundaryBudget.limitMicroUsd, 9_000_000);

    const boundaryStatusRes = await getPath('/budgets/status');
    assert.equal(boundaryStatusRes.status, 200);
    const boundaryEnvelope = shared.budgetStatusListResponseSchema.parse(
      await boundaryStatusRes.json(),
    );
    const boundaryStatus = boundaryEnvelope.budgets.find((s) => s.budget.id === overBudget.id);
    assertStatus(boundaryStatus, boundaryBudget, expected.weekly, {
      spentMicroUsd: 9_000_000,
      remainingMicroUsd: 0,
      pctUsed: 100,
      thresholdsCrossed: [50, 80, 100],
      nextThresholdPct: null,
      status: 'over',
    });
    console.log('  ✓ status: UTC, active-first, exact spend/pct/thresholds/period for 4 budgets');
    console.log(
      '  ✓ over budget: negative remaining + pct 180; exact 100% boundary over with remaining 0',
    );

    // 7. Partial PATCH semantics + merged scope/scopeRef validation.
    const renameRes = await patchBudget(aiToolsMonthly.id, { name: '  Renamed AI tools  ' });
    assert.equal(renameRes.status, 200);
    const renamed = shared.budgetResponseSchema.parse(await renameRes.json()).budget;
    assert.equal(renamed.id, aiToolsMonthly.id);
    assert.equal(renamed.name, 'Renamed AI tools');
    assert.equal(renamed.scope, 'category');
    assert.equal(renamed.scopeRef, 'ai_tool');
    assert.equal(renamed.period, 'monthly');
    assert.equal(renamed.limitMicroUsd, 30_000_000);
    assert.deepEqual(renamed.thresholds, [50, 80, 100]);
    assert.equal(renamed.isActive, true);
    assert.equal(renamed.createdAt, aiToolsMonthly.createdAt);
    assertIsoTimestamp(renamed.updatedAt, 'renamed.updatedAt');
    assert.equal(
      query(
        `select name, scope, scope_ref, period, limit_micro_usd, array_to_string(thresholds, ','), is_active from budgets where id = '${aiToolsMonthly.id}'`,
      )[0],
      'Renamed AI tools|category|ai_tool|monthly|30000000|50,80,100|t',
      'rename PATCH preserves other fields in DB',
    );

    const thresholdsRes = await patchBudget(aiToolsMonthly.id, { thresholds: [100, 25] });
    assert.equal(thresholdsRes.status, 200);
    const withThresholds = shared.budgetResponseSchema.parse(await thresholdsRes.json()).budget;
    assert.equal(withThresholds.name, 'Renamed AI tools');
    assert.equal(withThresholds.scope, 'category');
    assert.equal(withThresholds.scopeRef, 'ai_tool');
    assert.equal(withThresholds.limitMicroUsd, 30_000_000);
    assert.deepEqual(withThresholds.thresholds, [25, 100]);
    assert.equal(withThresholds.isActive, true);

    const limitRes = await patchBudget(aiToolsMonthly.id, { limitUsd: '50.00' });
    assert.equal(limitRes.status, 200);
    const withLimit = shared.budgetResponseSchema.parse(await limitRes.json()).budget;
    assert.equal(withLimit.name, 'Renamed AI tools');
    assert.equal(withLimit.limitMicroUsd, 50_000_000);
    assert.deepEqual(withLimit.thresholds, [25, 100]);
    assert.equal(
      query(
        `select name, limit_micro_usd, array_to_string(thresholds, ',') from budgets where id = '${aiToolsMonthly.id}'`,
      )[0],
      'Renamed AI tools|50000000|25,100',
      'threshold + limit PATCHes persist in DB',
    );

    for (const [label, body] of [
      ['empty patch', {}],
      ['zero limit', { limitUsd: '0' }],
      ['empty thresholds', { thresholds: [] }],
      ['duplicate thresholds', { thresholds: [50, 50] }],
      ['blank name', { name: '   ' }],
      ['bad period', { period: 'daily' }],
      ['bad scope', { scope: 'team' }],
    ]) {
      const res = await patchBudget(aiToolsMonthly.id, body);
      await res.text();
      assert.equal(res.status, 400, `PATCH with ${label} returns 400`);
    }
    assert.equal(
      query(
        `select name, limit_micro_usd, array_to_string(thresholds, ',') from budgets where id = '${aiToolsMonthly.id}'`,
      )[0],
      'Renamed AI tools|50000000|25,100',
      'invalid PATCHes left the row unchanged',
    );

    const invalidMerged = [
      ['provider scope + category ref', openRouterWeekly.id, { scopeRef: 'ai_tool' }],
      ['provider scope + unknown ref', openRouterWeekly.id, { scopeRef: 'nope' }],
      [
        'category scope + provider ref',
        openRouterWeekly.id,
        { scope: 'category', scopeRef: 'openrouter' },
      ],
      ['total -> provider without ref', totalMonthly.id, { scope: 'provider' }],
      ['total -> category without ref', totalMonthly.id, { scope: 'category' }],
      ['total + non-null ref', totalMonthly.id, { scopeRef: 'openrouter' }],
    ];
    for (const [label, id, body] of invalidMerged) {
      const res = await patchBudget(id, body);
      await res.text();
      assert.equal(res.status, 400, `PATCH merged invalid (${label}) returns 400`);
    }
    assert.equal(
      query(
        `select name, scope, scope_ref, period, limit_micro_usd, array_to_string(thresholds, ','), is_active from budgets where id = '${openRouterWeekly.id}'`,
      )[0],
      'OpenRouter weekly|provider|openrouter|weekly|10000000|50,80|t',
      'invalid merged PATCHes left provider budget unchanged',
    );
    assert.equal(
      query(
        `select name, scope, scope_ref is null, period, limit_micro_usd, array_to_string(thresholds, ','), is_active from budgets where id = '${totalMonthly.id}'`,
      )[0],
      'Total monthly|total|t|monthly|100000000|50,80,100|t',
      'invalid merged PATCHes left total budget unchanged',
    );

    const scopeTotalRes = await patchBudget(openRouterWeekly.id, { scope: 'total' });
    assert.equal(scopeTotalRes.status, 200);
    const scopeTotal = shared.budgetResponseSchema.parse(await scopeTotalRes.json()).budget;
    assert.equal(scopeTotal.scope, 'total');
    assert.equal(scopeTotal.scopeRef, null);
    assert.equal(scopeTotal.name, 'OpenRouter weekly');
    assert.equal(scopeTotal.period, 'weekly');
    assert.equal(scopeTotal.limitMicroUsd, 10_000_000);
    assert.deepEqual(scopeTotal.thresholds, [50, 80]);
    assert.equal(scopeTotal.isActive, true);
    assert.equal(
      query(`select scope, scope_ref is null from budgets where id = '${openRouterWeekly.id}'`)[0],
      'total|t',
      'PATCH scope total clears scope_ref in DB',
    );

    const unknownPatchRes = await patchBudget(UNKNOWN_UUID, { name: 'Nope' });
    await unknownPatchRes.text();
    assert.equal(unknownPatchRes.status, 404, 'PATCH unknown UUID returns 404');

    const malformedPatchRes = await patchBudget('not-a-uuid', { name: 'Nope' });
    await malformedPatchRes.text();
    assert.equal(malformedPatchRes.status, 400, 'PATCH malformed UUID returns 400');
    console.log(
      '  ✓ PATCH partial trims name, sorts thresholds, converts µUSD; scope total clears scopeRef',
    );
    console.log(
      '  ✓ PATCH empty/merged-invalid → 400 (row unchanged); unknown UUID → 404; malformed → 400',
    );

    // 8. Ownership: second user cannot read/update/delete first user's budgets.
    const second = await registerQaUser(apiUrl, webUrl);
    secondUserId = second.userId;
    const secondCookie = await loginCookie(apiUrl, webUrl, second.email, second.password);

    const foreignGetRes = await getPath(`/budgets/${totalMonthly.id}`, secondCookie);
    await foreignGetRes.text();
    assert.equal(foreignGetRes.status, 404, 'foreign GET returns 404');

    const foreignPatchRes = await patchBudget(totalMonthly.id, { name: 'Hijacked' }, secondCookie);
    await foreignPatchRes.text();
    assert.equal(foreignPatchRes.status, 404, 'foreign PATCH returns 404');

    const foreignDeleteRes = await deleteBudget(totalMonthly.id, secondCookie);
    await foreignDeleteRes.text();
    assert.equal(foreignDeleteRes.status, 404, 'foreign DELETE returns 404');

    const secondListRes = await getPath('/budgets', secondCookie);
    assert.equal(secondListRes.status, 200);
    assert.deepEqual(shared.budgetListResponseSchema.parse(await secondListRes.json()), {
      budgets: [],
    });

    const secondStatusRes = await getPath('/budgets/status', secondCookie);
    assert.equal(secondStatusRes.status, 200);
    const secondStatus = shared.budgetStatusListResponseSchema.parse(await secondStatusRes.json());
    assert.equal(secondStatus.timezone, 'UTC');
    assert.deepEqual(secondStatus.budgets, []);
    assertIsoTimestamp(secondStatus.generatedAt, 'second user status generatedAt');

    const ownerCheckRes = await getPath(`/budgets/${totalMonthly.id}`);
    assert.equal(ownerCheckRes.status, 200);
    const ownerCheck = shared.budgetResponseSchema.parse(await ownerCheckRes.json());
    assert.equal(ownerCheck.budget.name, 'Total monthly');
    assert.equal(ownerCheck.budget.scope, 'total');
    assert.equal(countRows('budgets', secondUserId), 0, 'second user stored no budgets');
    console.log(
      '  ✓ ownership: foreign GET/PATCH/DELETE → 404; second list/status empty; owner untouched',
    );

    // 9. DELETE: 204 empty, row gone, alert_events cascade, repeat/GET 404, list/status exclude.
    const [alertEventId] = query(
      `insert into alert_events (budget_id, user_id, threshold_pct, period_key, message) values ('${overBudget.id}', '${userId}', 50, '${expected.weekly.periodKey}', 'qa cascade check') returning id`,
    );
    assert.ok(alertEventId, 'dummy alert_events row inserted');
    assert.equal(
      Number(query(`select count(*) from alert_events where budget_id = '${overBudget.id}'`)[0]),
      1,
      'dummy alert event exists before DELETE',
    );

    const deleteRes = await deleteBudget(overBudget.id);
    const deleteBody = await deleteRes.text();
    assert.equal(deleteRes.status, 204, `DELETE returned HTTP ${deleteRes.status}`);
    assert.equal(deleteBody, '', '204 response body is empty');
    assert.equal(
      query(`select count(*) from budgets where id = '${overBudget.id}'`)[0],
      '0',
      'deleted budget row is gone',
    );
    assert.equal(
      query(`select count(*) from alert_events where id = '${alertEventId}'`)[0],
      '0',
      'alert_events row cascade-deleted with budget',
    );

    const repeatDeleteRes = await deleteBudget(overBudget.id);
    await repeatDeleteRes.text();
    assert.equal(repeatDeleteRes.status, 404, 'repeat DELETE returns 404');

    const deletedGetRes = await getPath(`/budgets/${overBudget.id}`);
    await deletedGetRes.text();
    assert.equal(deletedGetRes.status, 404, 'GET after DELETE returns 404');

    const listAfterDeleteRes = await getPath('/budgets');
    assert.equal(listAfterDeleteRes.status, 200);
    const listAfterDelete = shared.budgetListResponseSchema.parse(await listAfterDeleteRes.json());
    assert.equal(listAfterDelete.budgets.length, 4);
    assert.deepEqual(
      new Set(listAfterDelete.budgets.map((b) => b.id)),
      new Set([totalMonthly.id, openRouterWeekly.id, aiToolsMonthly.id, inactiveTotal.id]),
    );
    assert.deepEqual(
      listAfterDelete.budgets.map((b) => b.isActive),
      [true, true, true, false],
    );
    assert.equal(listAfterDelete.budgets.at(-1).id, inactiveTotal.id);

    const statusAfterDeleteRes = await getPath('/budgets/status');
    assert.equal(statusAfterDeleteRes.status, 200);
    const statusAfterDelete = shared.budgetStatusListResponseSchema.parse(
      await statusAfterDeleteRes.json(),
    );
    assert.equal(statusAfterDelete.budgets.length, 4);
    assert.deepEqual(
      new Set(statusAfterDelete.budgets.map((s) => s.budget.id)),
      new Set([totalMonthly.id, openRouterWeekly.id, aiToolsMonthly.id, inactiveTotal.id]),
    );
    assert.equal(statusAfterDelete.budgets.at(-1).budget.id, inactiveTotal.id);
    assert.equal(
      statusAfterDelete.budgets.find((s) => s.budget.id === totalMonthly.id).spentMicroUsd,
      42_000_000,
    );
    console.log(
      '  ✓ DELETE 204 empty; row + alert_events cascaded; repeat/GET 404; list/status exclude it',
    );

    // 10. Alerts read API: empty list, auth/validation, seeded row via shared schema, isolation.
    const emptyAlertsRes = await getPath('/alerts');
    assert.equal(emptyAlertsRes.status, 200);
    const emptyAlerts = shared.alertListResponseSchema.parse(await emptyAlertsRes.json());
    assert.deepEqual(emptyAlerts, { alerts: [] });

    const unauthAlertsRes = await fetch(`${apiUrl}/alerts`);
    await unauthAlertsRes.text();
    assert.equal(unauthAlertsRes.status, 401, 'unauthenticated GET /alerts returns 401');

    for (const badLimit of ['0', '201', 'abc']) {
      const res = await getPath(`/alerts?limit=${badLimit}`);
      await res.text();
      assert.equal(res.status, 400, `GET /alerts?limit=${badLimit} returns 400`);
    }

    const [seededAlertId] = query(
      `insert into alert_events (budget_id, user_id, threshold_pct, period_key, message) values ('${totalMonthly.id}', '${userId}', 80, '${expected.monthly.periodKey}', 'qa alert') returning id`,
    );
    assert.ok(seededAlertId, 'seeded alert_events row has an id');
    assert.equal(
      Number(query(`select count(*) from alert_events where user_id = '${userId}'`)[0]),
      1,
      'one alert_events row stored for QA user',
    );

    const alertsRes = await getPath('/alerts?limit=10');
    assert.equal(alertsRes.status, 200);
    const alertsEnvelope = shared.alertListResponseSchema.parse(await alertsRes.json());
    assert.equal(alertsEnvelope.alerts.length, 1);
    const [seededAlert] = alertsEnvelope.alerts;
    assert.equal(seededAlert.id, seededAlertId);
    assert.equal(seededAlert.budgetId, totalMonthly.id);
    assert.equal(seededAlert.budgetName, 'Total monthly');
    assert.equal(seededAlert.thresholdPct, 80);
    assert.equal(seededAlert.periodKey, expected.monthly.periodKey);
    assert.equal(seededAlert.message, 'qa alert');
    assertIsoTimestamp(seededAlert.deliveredAt, 'seeded alert deliveredAt');
    assertIsoTimestamp(seededAlert.createdAt, 'seeded alert createdAt');

    const secondAlertsRes = await getPath('/alerts', secondCookie);
    assert.equal(secondAlertsRes.status, 200);
    assert.deepEqual(shared.alertListResponseSchema.parse(await secondAlertsRes.json()), {
      alerts: [],
    });

    const defaultAlertsRes = await getPath('/alerts');
    assert.equal(defaultAlertsRes.status, 200);
    assert.equal(
      shared.alertListResponseSchema.parse(await defaultAlertsRes.json()).alerts.length,
      1,
      'default GET /alerts returns the seeded row',
    );
    console.log(
      '  ✓ GET /alerts empty/401/400; seeded alert parsed with budgetName + periodKey; second user gets []',
    );
  } finally {
    const userIds = [userId, secondUserId].filter(Boolean);
    for (const id of userIds) query(`delete from users where id = '${id}'`);
    for (const id of userIds) {
      assert.equal(countRows('users', id, 'id'), 0, 'QA user deleted');
      for (const table of ['budgets', 'subscriptions', 'usage_transactions', 'alert_events']) {
        assert.equal(countRows(table, id), 0, `QA user ${table} rows cascade-deleted`);
      }
    }
    console.log(
      '  ✓ cleanup cascade-deletes QA users and all budgets/subscriptions/usage/alert_events rows',
    );
  }
}
