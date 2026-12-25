/**
 * CostGuard money utilities.
 *
 * THE RULE: all money in the app is integer micro-dollars (µUSD).
 *   1 µUSD = $0.000001  (enough precision for AI token costs).
 *   $1.00 = 1_000_000 µUSD.
 *
 * Postgres stores numeric(18,6) USD; the API layer converts to µUSD immediately.
 * Never perform float arithmetic on money outside this module.
 */

import type { BillingCycle, BudgetPeriod } from './enums.js';

export const MICRO_USD_PER_USD = 1_000_000n;

/** Convert a USD string/number (from DB `numeric`) to integer µUSD. */
export function usdToMicroUsd(usd: string | number): number {
  if (typeof usd === 'number') usd = usd.toFixed(6);
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(usd.trim());
  if (!match) throw new Error(`Invalid USD value: ${usd}`);
  const whole = BigInt(match[1] ?? '0');
  const frac = BigInt((match[2] ?? '').padEnd(6, '0') || '0');
  const value = whole * MICRO_USD_PER_USD + frac;
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`USD value exceeds safe micro-dollar range: ${usd}`);
  }
  return Number(value);
}

/** Convert integer µUSD to a USD decimal string (6 dp, exact). */
export function microUsdToUsd(microUsd: number): string {
  if (!Number.isSafeInteger(microUsd)) throw new Error(`Not an integer µUSD: ${microUsd}`);
  const sign = microUsd < 0 ? '-' : '';
  const abs = BigInt(Math.abs(microUsd));
  const whole = abs / MICRO_USD_PER_USD;
  const frac = (abs % MICRO_USD_PER_USD).toString().padStart(6, '0');
  return `${sign}${whole}.${frac}`;
}

/**
 * Format µUSD for human display.
 * - `abs < $0.01` → 4 decimals ($0.0004), ≥ that → 2 decimals ($29.00).
 * - `compact` → k-suffix above $1,000.
 */
export function formatUsd(microUsd: number, opts: { compact?: boolean } = {}): string {
  const sign = microUsd < 0 ? '-' : '';
  const abs = Math.abs(microUsd);
  const digits = abs < 0.01 * Number(MICRO_USD_PER_USD) ? 6 : 2;
  const usd = abs / Number(MICRO_USD_PER_USD);
  if (opts.compact && usd >= 1000) {
    return `${sign}$${(usd / 1000).toFixed(1)}k`;
  }
  return `${sign}$${usd.toFixed(digits)}`;
}

/** Add a collection of µUSD amounts safely. */
export function sumMicroUsd(values: Iterable<number>): number {
  let acc = 0;
  for (const v of values) {
    if (!Number.isSafeInteger(v)) throw new Error(`Non-integer µUSD in sum: ${v}`);
    acc += v;
  }
  return acc;
}

/** Percentage helpers (integer-safe where possible). */
export function pctOf(spendMicroUsd: number, limitMicroUsd: number): number {
  if (limitMicroUsd <= 0) return 0;
  return Math.min(100, (spendMicroUsd / limitMicroUsd) * 100);
}

/** Normalize a subscription price across billing cycles → monthly µUSD. */
export function toMonthlyMicroUsd(
  priceMicroUsd: number,
  cycle: 'monthly' | 'yearly' | 'weekly' | 'usage',
): number {
  switch (cycle) {
    case 'monthly':
      return priceMicroUsd;
    case 'yearly':
      return Math.round(priceMicroUsd / 12);
    case 'weekly':
      return Math.round((priceMicroUsd * 52) / 12);
    case 'usage':
      return priceMicroUsd;
  }
}

/** Normalize a subscription price to the budget period (µUSD, per-row rounding). */
export function toPeriodMicroUsd(
  priceMicroUsd: number,
  cycle: BillingCycle,
  period: BudgetPeriod,
): number {
  const monthly = toMonthlyMicroUsd(priceMicroUsd, cycle);
  return period === 'monthly' ? monthly : Math.round((monthly * 12) / 52);
}
