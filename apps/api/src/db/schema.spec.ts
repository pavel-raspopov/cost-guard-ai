import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { alertEvents } from './schema.js';

describe('alert_events schema', () => {
  it('dedupes per budget, threshold and budget-period key', () => {
    const config = getTableConfig(alertEvents);
    const columns = config.columns.map((column) => column.name);
    expect(columns).toContain('period_key');

    const uniqueIndex = config.indexes.find(
      (index) => index.config.name === 'alert_events_budget_threshold_period_idx',
    );
    expect(uniqueIndex).toBeDefined();
    expect(uniqueIndex?.config.unique).toBe(true);
    expect(
      uniqueIndex?.config.columns.map((column) => (column as { name?: string }).name),
    ).toEqual(['budget_id', 'threshold_pct', 'period_key']);

    // The old full-timestamp unique index (which never deduped a period) is gone.
    expect(
      config.indexes.some(
        (index) => index.config.name === 'alert_events_budget_threshold_day_idx',
      ),
    ).toBe(false);
  });
});
