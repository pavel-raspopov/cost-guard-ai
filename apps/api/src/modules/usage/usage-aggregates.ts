import {
  sumMicroUsd,
  usdToMicroUsd,
  type Provider,
  type UsageAggregatesResponse,
} from '@costguard/shared';
import { dayKeyInTimeZone } from './usage-range.js';

export interface UsageRowForAggregate {
  provider: string;
  model: string | null;
  tokensPrompt: number;
  tokensCompletion: number;
  costUsd: string;
  occurredAt: Date;
}

export function aggregateUsageRows(
  rows: readonly UsageRowForAggregate[],
  range: { from: string; to: string; timezone: string },
): UsageAggregatesResponse {
  const days = new Map<string, number[]>();
  const models = new Map<
    string,
    { model: string | null; provider: Provider; costs: number[] }
  >();
  const providers = new Map<string, { provider: Provider; costs: number[] }>();
  const allCosts: number[] = [];
  let tokensPrompt = 0;
  let tokensCompletion = 0;

  for (const row of rows) {
    const cost = usdToMicroUsd(row.costUsd);
    const provider = row.provider as Provider;
    const day = dayKeyInTimeZone(row.occurredAt, range.timezone);
    allCosts.push(cost);
    tokensPrompt += row.tokensPrompt;
    tokensCompletion += row.tokensCompletion;

    days.set(day, [...(days.get(day) ?? []), cost]);
    const modelKey = `${provider}\u0000${row.model ?? ''}`;
    const modelBucket = models.get(modelKey) ?? { model: row.model, provider, costs: [] };
    modelBucket.costs.push(cost);
    models.set(modelKey, modelBucket);
    const providerBucket = providers.get(provider) ?? { provider, costs: [] };
    providerBucket.costs.push(cost);
    providers.set(provider, providerBucket);
  }

  const byDay = [...days.entries()]
    .map(([date, costs]) => ({
      date,
      costMicroUsd: sumMicroUsd(costs),
      transactions: costs.length,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const byModel = [...models.values()]
    .map((b) => ({
      model: b.model,
      provider: b.provider,
      costMicroUsd: sumMicroUsd(b.costs),
      transactions: b.costs.length,
    }))
    .sort(
      (a, b) =>
        b.costMicroUsd - a.costMicroUsd ||
        a.provider.localeCompare(b.provider) ||
        (a.model ?? '').localeCompare(b.model ?? ''),
    );

  const byProvider = [...providers.values()]
    .map((b) => ({
      provider: b.provider,
      costMicroUsd: sumMicroUsd(b.costs),
      transactions: b.costs.length,
    }))
    .sort(
      (a, b) => b.costMicroUsd - a.costMicroUsd || a.provider.localeCompare(b.provider),
    );

  return {
    range,
    totals: {
      costMicroUsd: sumMicroUsd(allCosts),
      transactions: allCosts.length,
      tokensPrompt,
      tokensCompletion,
    },
    byDay,
    byModel,
    byProvider,
  };
}
