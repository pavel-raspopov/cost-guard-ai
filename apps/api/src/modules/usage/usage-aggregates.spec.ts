import { usageAggregatesResponseSchema } from '@costguard/shared';
import { describe, expect, it } from 'vitest';
import { aggregateUsageRows, type UsageRowForAggregate } from './usage-aggregates.js';

const RANGE = { from: '2026-12-01', to: '2026-12-31', timezone: 'UTC' };

function row(overrides: Partial<UsageRowForAggregate> = {}): UsageRowForAggregate {
  return {
    provider: 'openai',
    model: 'gpt-4o',
    tokensPrompt: 0,
    tokensCompletion: 0,
    costUsd: '0.000000',
    occurredAt: new Date('2026-12-22T10:00:00Z'),
    ...overrides,
  };
}

describe('aggregateUsageRows', () => {
  it('sums exact µUSD, counts, tokens, and sorts buckets', () => {
    const result = aggregateUsageRows(
      [
        row({
          provider: 'openai',
          model: 'gpt-4o',
          tokensPrompt: 100,
          tokensCompletion: 50,
          costUsd: '1.250000',
          occurredAt: new Date('2026-12-22T10:00:00Z'),
        }),
        row({
          provider: 'openai',
          model: 'gpt-4o',
          tokensPrompt: 20,
          tokensCompletion: 10,
          costUsd: '0.500000',
          occurredAt: new Date('2026-12-23T10:00:00Z'),
        }),
        row({
          provider: 'anthropic',
          model: null,
          tokensPrompt: 10,
          tokensCompletion: 5,
          costUsd: '0.250000',
          occurredAt: new Date('2026-12-23T11:00:00Z'),
        }),
      ],
      RANGE,
    );

    expect(result.range).toEqual(RANGE);
    expect(result.totals).toEqual({
      costMicroUsd: 2_000_000,
      transactions: 3,
      tokensPrompt: 130,
      tokensCompletion: 65,
    });

    expect(result.byDay).toEqual([
      { date: '2026-12-22', costMicroUsd: 1_250_000, transactions: 1 },
      { date: '2026-12-23', costMicroUsd: 750_000, transactions: 2 },
    ]);

    expect(result.byModel).toEqual([
      { model: 'gpt-4o', provider: 'openai', costMicroUsd: 1_750_000, transactions: 2 },
      { model: null, provider: 'anthropic', costMicroUsd: 250_000, transactions: 1 },
    ]);

    expect(result.byProvider).toEqual([
      { provider: 'openai', costMicroUsd: 1_750_000, transactions: 2 },
      { provider: 'anthropic', costMicroUsd: 250_000, transactions: 1 },
    ]);

    expect(usageAggregatesResponseSchema.parse(result)).toEqual(result);
  });

  it('groups null models together within a provider, separately from named models', () => {
    const result = aggregateUsageRows(
      [
        row({ provider: 'openrouter', model: null, costUsd: '0.100000' }),
        row({ provider: 'openrouter', model: null, costUsd: '0.200000' }),
        row({ provider: 'openrouter', model: 'auto', costUsd: '0.050000' }),
        row({ provider: 'openai', model: 'gpt-4o', costUsd: '0.300000' }),
      ],
      RANGE,
    );

    expect(result.byModel).toEqual([
      { model: 'gpt-4o', provider: 'openai', costMicroUsd: 300_000, transactions: 1 },
      { model: null, provider: 'openrouter', costMicroUsd: 300_000, transactions: 2 },
      { model: 'auto', provider: 'openrouter', costMicroUsd: 50_000, transactions: 1 },
    ]);
  });

  it('breaks cost ties deterministically by provider then model', () => {
    const result = aggregateUsageRows(
      [
        row({ provider: 'openai', model: 'b-model', costUsd: '0.100000' }),
        row({ provider: 'openai', model: 'a-model', costUsd: '0.100000' }),
        row({ provider: 'anthropic', model: 'z-model', costUsd: '0.100000' }),
      ],
      RANGE,
    );

    expect(result.byModel.map((b) => `${b.provider}:${b.model}`)).toEqual([
      'anthropic:z-model',
      'openai:a-model',
      'openai:b-model',
    ]);
    expect(result.byProvider.map((b) => b.provider)).toEqual(['openai', 'anthropic']);
    expect(
      aggregateUsageRows(
        [
          row({ provider: 'openai', model: 'm', costUsd: '0.100000' }),
          row({ provider: 'anthropic', model: 'm', costUsd: '0.100000' }),
        ],
        RANGE,
      ).byProvider.map((b) => b.provider),
    ).toEqual(['anthropic', 'openai']);
  });

  it('returns zero totals and empty arrays for no rows', () => {
    const result = aggregateUsageRows([], RANGE);
    expect(result).toEqual({
      range: RANGE,
      totals: {
        costMicroUsd: 0,
        transactions: 0,
        tokensPrompt: 0,
        tokensCompletion: 0,
      },
      byDay: [],
      byModel: [],
      byProvider: [],
    });
    expect(usageAggregatesResponseSchema.parse(result)).toEqual(result);
  });

  it('buckets days in the range timezone', () => {
    const moscow = { from: '2026-12-01', to: '2026-12-31', timezone: 'Europe/Moscow' };
    const result = aggregateUsageRows(
      [
        row({
          costUsd: '0.400000',
          occurredAt: new Date('2026-12-23T23:30:00Z'),
        }),
        row({
          costUsd: '0.100000',
          occurredAt: new Date('2026-12-23T20:00:00Z'),
        }),
      ],
      moscow,
    );

    expect(result.byDay).toEqual([
      { date: '2026-12-23', costMicroUsd: 100_000, transactions: 1 },
      { date: '2026-12-24', costMicroUsd: 400_000, transactions: 1 },
    ]);
  });

  it('handles sub-cent precision without float drift', () => {
    const result = aggregateUsageRows(
      [
        row({ costUsd: '0.000001' }),
        row({ costUsd: '0.000002' }),
        row({ costUsd: '0.000001' }),
      ],
      RANGE,
    );
    expect(result.totals.costMicroUsd).toBe(4);
  });
});
