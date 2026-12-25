import { describe, expect, it } from 'vitest';
import { isUniqueViolation } from './pg-errors.js';

describe('isUniqueViolation', () => {
  it('detects a direct 23505 code and a Drizzle-wrapped cause chain', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(
      isUniqueViolation(
        Object.assign(new Error('duplicate key'), {
          cause: Object.assign(new Error('pg error'), { code: '23505' }),
        }),
      ),
    ).toBe(true);
    expect(
      isUniqueViolation(
        Object.assign(new Error('outer'), {
          cause: Object.assign(new Error('mid'), {
            cause: { code: '23505' },
          }),
        }),
      ),
    ).toBe(true);
  });

  it('returns false for other errors, null and cyclic-safe depth', () => {
    expect(isUniqueViolation({ code: '53100' })).toBe(false);
    expect(isUniqueViolation(new Error('boom'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation('23505')).toBe(false);
    const cyclic: { cause?: unknown } = {};
    cyclic.cause = cyclic;
    expect(isUniqueViolation(cyclic)).toBe(false);
  });
});
