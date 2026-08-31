/** Parses simple duration strings like `7d`, `12h`, `30m`, `45s` to milliseconds. */
export function parseDurationMs(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const unitMs: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return Number(match[1]) * unitMs[match[2]];
}

/** Same as {@link parseDurationMs} but in whole seconds (for JWT `expiresIn`). */
export function parseDurationSeconds(value: string): number {
  return Math.round(parseDurationMs(value) / 1000);
}
