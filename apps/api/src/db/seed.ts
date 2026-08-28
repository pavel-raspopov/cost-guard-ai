/**
 * Demo seed — run with `pnpm db:seed`.
 * Creates a local demo user, subscriptions, 30 days of usage, and a total budget.
 * Idempotent: skips if the demo user already exists. Dev data only — never run in prod.
 */
import { randomUUID } from 'node:crypto';
import { argon2id, hash } from 'argon2';
import { connection, db } from './client.js';
import { budgets, subscriptions, usageTransactions, users } from './schema.js';

const DEMO_EMAIL = 'demo@costguard.local';
const DAY_MS = 86_400_000;

function isoDaysAgo(days: number, hour = 12): Date {
  return new Date(Date.now() - days * DAY_MS + hour * 3_600_000);
}

// Deterministic pseudo-random daily spend (µUSD) per model for a realistic demo.
const DAILY_SPEND: Array<{ model: string; usd: number }> = [
  { model: 'anthropic/claude-sonnet', usd: 0.42 },
  { model: 'openai/gpt-4o-mini', usd: 0.18 },
  { model: 'openrouter/auto', usd: 0.09 },
  { model: 'meta-llama/llama-3.3-70b', usd: 0.07 },
];

async function seed() {
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  if (existing.length > 0) {
    console.log('Seed skipped — a user already exists.');
    await connection.end();
    return;
  }

  const [user] = await db
    .insert(users)
    .values({
      email: DEMO_EMAIL,
      passwordHash: await hash('costguard123', { type: argon2id }),
      timezone: 'UTC',
    })
    .returning({ id: users.id });
  if (!user) throw new Error('Failed to insert user');

  await db.insert(subscriptions).values([
    {
      userId: user.id,
      name: 'Cursor Pro',
      vendor: 'Anysphere',
      category: 'ai_tool',
      priceMicroUsd: 20_000_000,
      currency: 'usd',
      billingCycle: 'monthly',
      nextRenewalAt: isoDaysAgo(-12),
      isActive: true,
    },
    {
      userId: user.id,
      name: 'OpenRouter credits',
      vendor: 'OpenRouter',
      category: 'ai_tool',
      priceMicroUsd: 10_000_000,
      currency: 'usd',
      billingCycle: 'monthly',
      isActive: true,
    },
    {
      userId: user.id,
      name: 'Vercel Hobby→Pro',
      vendor: 'Vercel',
      category: 'hosting',
      priceMicroUsd: 20_000_000,
      currency: 'usd',
      billingCycle: 'monthly',
      isActive: true,
    },
  ]);

  const usage: (typeof usageTransactions.$inferInsert)[] = [];
  for (let d = 0; d < 30; d++) {
    for (const entry of DAILY_SPEND) {
      usage.push({
        userId: user.id,
        source: 'api_sync',
        provider: 'openrouter',
        model: entry.model,
        tokensPrompt: 2_000 + ((d * 997) % 4_000),
        tokensCompletion: 400 + ((d * 313) % 1_200),
        costUsd: entry.usd.toFixed(6),
        occurredAt: isoDaysAgo(d, 9 + (d % 12)),
        dedupeHash: randomUUID(),
      });
    }
  }
  await db.insert(usageTransactions).values(usage);

  await db.insert(budgets).values({
    userId: user.id,
    name: 'Total monthly ceiling',
    scope: 'total',
    period: 'monthly',
    limitMicroUsd: 50_000_000,
    thresholds: [50, 80, 100],
    isActive: true,
  });

  await connection.end();
  console.log(
    `Seeded: ${DEMO_EMAIL}, 3 subscriptions, ${usage.length} usage rows, 1 budget → done.`,
  );
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await connection.end();
  process.exit(1);
});
