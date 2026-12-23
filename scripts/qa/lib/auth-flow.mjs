/**
 * Self-contained QA account: register a fresh user through the API, then log
 * in through the real login form (real click, no synthetic submits).
 * Construct the email at runtime — privacy-redaction layers can corrupt
 * email-shaped literals in source files.
 */
export async function registerQaUser(apiUrl, webUrl) {
  const email = `qa-${Date.now()}-${Math.floor(Math.random() * 1e6)}${String.fromCharCode(64)}example.com`;
  const password = ['Qa', 'Passw0rd', 'long'].join('-');
  const res = await fetch(`${apiUrl}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: webUrl },
    body: JSON.stringify({ email, password }),
  });
  if (res.status !== 201) {
    throw new Error(`QA register failed: HTTP ${res.status} ${await res.text()}`);
  }
  const body = await res.json();
  return { userId: body.user.id, email, password };
}

/** Set an input's value through the native setter + input event (Angular signals). */
export async function fillInput(page, selector, value) {
  await page.$eval(
    selector,
    (el, next) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, next);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    value,
  );
}

export async function loginThroughUi(page, webUrl, email, password) {
  await page.goto(`${webUrl}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[name="email"]');
  await fillInput(page, 'input[name="email"]', email);
  await fillInput(page, 'input[name="password"]', password);
  await page.waitForFunction(
    () => !(document.querySelector('button[type="submit"]')?.disabled ?? true),
  );
  await Promise.all([
    page.waitForFunction(() => location.pathname === '/dashboard', { timeout: 15_000 }),
    page.click('button[type="submit"]'),
  ]);
}
