const STATUS_RE = /status of (\d{3})/;

/**
 * Collect browser console errors / page errors, excluding expected HTTP
 * failure statuses (e.g. the login 401 and the invalid-key 422).
 */
export function attachConsoleSweep(page, { allowStatuses = [] } = {}) {
  const allowed = new Set(allowStatuses);
  const errors = [];

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    const match = STATUS_RE.exec(text);
    if (match && allowed.has(Number(match[1]))) return;
    errors.push(`console: ${text}`);
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });

  return {
    errors,
    assertClean() {
      if (errors.length > 0) {
        throw new Error(`Unexpected browser errors:\n${errors.join('\n')}`);
      }
    },
  };
}
