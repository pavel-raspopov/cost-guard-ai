/**
 * Mock data for Phase 1 — 03 Web shell. Shapes mirror the future API
 * aggregates (Phase 2) so switching to live data is a data-source swap only.
 * ALL amounts are integer µUSD (micro-dollars).
 */

import { CgChartBar } from '../shared';

export interface MonthBudgetSnapshot {
  readonly monthSpend: number;
  readonly budgetLimit: number;
}

export interface TopModelRow {
  readonly model: string;
  readonly provider: 'openrouter' | 'openai' | 'anthropic';
  readonly cost: number;
  readonly requests: number;
}

export interface SubscriptionMiniRow {
  readonly name: string;
  readonly monthlyCost: number;
  readonly active: boolean;
}

export interface DashboardMockData {
  readonly month: MonthBudgetSnapshot;
  /** Last 30 days of spend, oldest → newest (µUSD/day). */
  readonly dailySpend: readonly number[];
  readonly dailyBars: readonly CgChartBar[];
  readonly topModels: readonly TopModelRow[];
  readonly subscriptions: readonly SubscriptionMiniRow[];
  readonly alerts: readonly { readonly severity: 'ok' | 'info' | 'warn' | 'danger'; readonly message: string }[];
}

/** Deterministic 30-day series (no randomness — stable snapshots/tests). */
function dailySeries(): number[] {
  const out: number[] = [];
  for (let day = 0; day < 30; day += 1) {
    const base = 3_400_000; // $3.40
    const drift = day * 46_000; // slowly rising usage
    const wave = Math.sin((day / 30) * Math.PI * 2) * 620_000;
    const weekend = day % 7 === 5 || day % 7 === 6 ? -900_000 : 0;
    out.push(Math.max(400_000, Math.round(base + drift + wave + weekend)));
  }
  return out;
}

export const DASHBOARD_MOCKS: DashboardMockData = {
  month: { monthSpend: 96_412_800, budgetLimit: 150_000_000 }, // $96.41 vs $150.00
  dailySpend: dailySeries(),
  dailyBars: dailySeries().map((value) => ({
    value,
    tone: value > 4_600_000 ? ('danger' as const) : ('accent' as const),
  })),
  topModels: [
    { model: 'anthropic/claude-sonnet-4.5', provider: 'anthropic', cost: 41_820_500, requests: 312 },
    { model: 'openai/gpt-5.2', provider: 'openai', cost: 28_640_000, requests: 198 },
    { model: 'google/gemini-3-pro', provider: 'openrouter', cost: 15_302_300, requests: 121 },
    { model: 'anthropic/claude-haiku-4.5', provider: 'anthropic', cost: 6_780_000, requests: 455 },
    { model: 'openai/gpt-5.2-mini', provider: 'openai', cost: 3_870_000, requests: 389 },
  ],
  subscriptions: [
    { name: 'Cursor Pro', monthlyCost: 20_000_000, active: true },
    { name: 'GitHub Copilot', monthlyCost: 10_000_000, active: true },
    { name: 'Vercel Pro', monthlyCost: 20_000_000, active: true },
    { name: 'JetBrains All Products', monthlyCost: 28_900_000, active: true },
    { name: 'Figma (paused)', monthlyCost: 15_000_000, active: false },
  ],
  alerts: [
    { severity: 'warn', message: 'AI budget at 64% — on pace to cross 80% on the 24th' },
    { severity: 'info', message: 'OpenRouter sync completed 12 min ago' },
  ],
};
