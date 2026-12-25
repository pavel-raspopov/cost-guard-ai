/**
 * PostgreSQL unique-violation detection. Drizzle wraps driver errors in a
 * DrizzleQueryError with the pg error under `.cause`, so inspect the cause chain.
 */
export function isUniqueViolation(err: unknown): boolean {
  let current: unknown = err;
  for (
    let depth = 0;
    depth < 4 && current && typeof current === 'object';
    depth += 1
  ) {
    if ((current as { code?: unknown }).code === '23505') return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
