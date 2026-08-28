/**
 * Cost forecasting (µUSD). Pure functions — no IO, fully unit-testable.
 */

export interface DaySpend {
  /** ISO date `YYYY-MM-DD` */
  date: string;
  spendMicroUsd: number;
}

export type ForecastSignal = 'under' | 'watch' | 'over';

export interface ForecastResult {
  averageDailyMicroUsd: number;
  projectedTotalMicroUsd: number;
  projectedDeltaMicroUsd: number;
  exceedDate: string | null;
  signal: ForecastSignal;
}

const DAY_MS = 86_400_000;

/** Linear regression slope (µUSD/day) over the history. NaN-safe. */
function trendDailyRate(history: DaySpend[]): number | null {
  if (history.length < 3) return null;
  const n = history.length;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += history[i]!.spendMicroUsd;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (history[i]!.spendMicroUsd - meanY);
    den += (i - meanX) ** 2;
  }
  if (den === 0) return null;
  return num / den;
}

/**
 * Project spend for a period.
 * @param history daily spends (chronological, oldest first) — at least the elapsed part of the period
 * @param budgetMicroUsd limit for the whole period
 * @param periodDays total days in the period (e.g. 28/30/31 monthly, 7 weekly)
 * @param elapsedDays days already elapsed in the period (history length ≈ elapsedDays)
 * @param today reference date (for computing the exceed date)
 */
export function projectSpend(
  history: DaySpend[],
  budgetMicroUsd: number,
  periodDays: number,
  elapsedDays: number,
  today: Date = new Date(),
): ForecastResult {
  const elapsed = Math.max(1, Math.min(elapsedDays, periodDays));
  const spent = history.reduce((acc, h) => acc + h.spendMicroUsd, 0);

  const slope = trendDailyRate(history);
  const avg = spent / elapsed;
  // Blend: if trend is flat/negative, stick to average; only raise the rate
  // when a real upward trend exists (helps catch runaway-warning early).
  const dailyRate = slope !== null && slope > avg ? Math.max(slope, avg) : avg;

  const projectedTotal = Math.max(dailyRate * periodDays, spent);
  const projectedDelta = projectedTotal - budgetMicroUsd;

  let signal: ForecastSignal = 'under';
  if (budgetMicroUsd > 0 && projectedTotal >= budgetMicroUsd) signal = 'over';
  else if (budgetMicroUsd > 0 && projectedTotal >= budgetMicroUsd * 0.8) signal = 'watch';

  let exceedDate: string | null = null;
  if (budgetMicroUsd > 0 && dailyRate > 0) {
    const remaining = budgetMicroUsd - spent;
    const daysToExceed = Math.floor(remaining / dailyRate) + 1;
    if (daysToExceed > 0 && elapsed + daysToExceed <= periodDays) {
      const d = new Date(today);
      d.setUTCHours(0, 0, 0, 0);
      d.setTime(d.getTime() + (daysToExceed + 1) * DAY_MS);
      exceedDate = d.toISOString().slice(0, 10);
    }
  }

  return {
    averageDailyMicroUsd: Math.round(avg),
    projectedTotalMicroUsd: Math.round(projectedTotal),
    projectedDeltaMicroUsd: Math.round(projectedDelta),
    exceedDate,
    signal,
  };
}
