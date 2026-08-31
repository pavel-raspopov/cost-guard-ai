/**
 * Mock data for Phase 1 — 04 Telegram Mini App shell. Shapes mirror the
 * future API aggregates (Phase 4 — 13 "Mini App live") so switching to live
 * data is a data-source swap only. ALL amounts are integer µUSD (micro-dollars).
 */

export interface TodayUsageRow {
  readonly model: string;
  readonly cost: number;
}

export interface TodayMockData {
  readonly month: { readonly spend: number; readonly limit: number };
  readonly todaySpend: number;
  readonly weekSpend: number;
  /** Recent usage rows, newest first. */
  readonly recent: readonly TodayUsageRow[];
}

/** Deterministic values (no randomness — stable snapshots/tests). */
export const TODAY_MOCKS: TodayMockData = {
  month: { spend: 96_412_800, limit: 150_000_000 }, // $96.41 of $150.00
  todaySpend: 3_842_100, // $3.84
  weekSpend: 27_140_500, // $27.14
  recent: [
    { model: 'anthropic/claude-sonnet-4.5', cost: 1_620_400 },
    { model: 'openai/gpt-5.2-mini', cost: 986_300 },
    { model: 'openai/gpt-5.2', cost: 742_900 },
    { model: 'anthropic/claude-haiku-4.5', cost: 492_500 },
  ],
};
