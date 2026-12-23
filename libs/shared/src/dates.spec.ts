import { describe, expect, it } from 'vitest';
import { isValidIsoDate } from './dates.js';

describe('isValidIsoDate', () => {
  it('accepts real calendar dates including leap days', () => {
    expect(isValidIsoDate('2026-12-23')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
  });

  it('rejects malformed and impossible dates', () => {
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-00-10')).toBe(false);
    expect(isValidIsoDate('2026-1-1')).toBe(false);
    expect(isValidIsoDate('2026-12-23T00:00:00Z')).toBe(false);
  });
});
