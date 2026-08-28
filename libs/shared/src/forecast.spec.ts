import { describe, expect, it } from 'vitest';
import { projectSpend, type DaySpend } from './forecast.js';

const day = (spendMicroUsd: number): DaySpend => ({
  date: '2026-08-01',
  spendMicroUsd,
});

describe('projectSpend', () => {
  it('projects flat spend as under budget', () => {
    const history = Array.from({ length: 7 }, () => day(100_000));
    const result = projectSpend(history, 5_000_000, 30, 7, new Date('2026-08-08'));
    expect(result.averageDailyMicroUsd).toBe(100_000);
    expect(result.projectedTotalMicroUsd).toBe(3_000_000);
    expect(result.signal).toBe('under');
    expect(result.exceedDate).toBeNull();
  });

  it('flags runaway spend as over with an exceed date', () => {
    const history = [100_000, 110_000, 120_000, 130_000, 140_000, 150_000, 160_000].map(day);
    const result = projectSpend(history, 1_000_000, 30, 7, new Date('2026-08-08'));
    expect(result.signal).toBe('over');
    expect(result.projectedTotalMicroUsd).toBeGreaterThan(1_000_000);
    expect(result.exceedDate).toBeTruthy();
    expect(result.exceedDate!).toBe('2026-08-10');
  });

  it('warns when projection crosses 80%', () => {
    const history = Array.from({ length: 7 }, () => day(100_000));
    // projected 3,000,000 / budget 3,500,000 ≈ 86% → watch
    const result = projectSpend(history, 3_500_000, 30, 7, new Date('2026-08-08'));
    expect(result.signal).toBe('watch');
  });

  it('is deterministic across runs', () => {
    const history = [10_000, 20_000, 30_000, 40_000].map(day);
    const a = projectSpend(history, 2_000_000, 30, 4, new Date('2026-08-05'));
    const b = projectSpend(history, 2_000_000, 30, 4, new Date('2026-08-05'));
    expect(a).toEqual(b);
  });

  it('handles near-empty history without crashing', () => {
    const result = projectSpend([], 1_000_000, 30, 1, new Date('2026-08-02'));
    expect(result.signal).toBe('under');
    expect(result.averageDailyMicroUsd).toBe(0);
  });
});
