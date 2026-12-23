import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  AuthUser,
  UsageAggregatesResponse,
  UsageEntry,
  UsageListResponse,
  UsageRangeQuery,
} from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { UsageService } from '../usage/usage.service';
import { UsagePage } from './usage';

const USER: AuthUser = {
  id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
  email: ['dev', 'example.com'].join('@'),
  currency: 'usd',
  timezone: 'UTC',
};

const AGGREGATES: UsageAggregatesResponse = {
  range: { from: '2026-11-24', to: '2026-12-23', timezone: 'UTC' },
  totals: {
    costMicroUsd: 13_750_000,
    transactions: 2,
    tokensPrompt: 1_200,
    tokensCompletion: 800,
  },
  byDay: [{ date: '2026-12-23', costMicroUsd: 13_750_000, transactions: 2 }],
  byModel: [
    { model: 'gpt-test', provider: 'openai', costMicroUsd: 11_250_000, transactions: 1 },
    { model: null, provider: 'openrouter', costMicroUsd: 2_500_000, transactions: 1 },
  ],
  byProvider: [
    { provider: 'openai', costMicroUsd: 11_250_000, transactions: 1 },
    { provider: 'openrouter', costMicroUsd: 2_500_000, transactions: 1 },
  ],
};

const ENTRY: UsageEntry = {
  id: '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f',
  connectionId: null,
  provider: 'openai',
  model: 'gpt-test',
  source: 'manual',
  tokensPrompt: 1_200,
  tokensCompletion: 800,
  costMicroUsd: 11_250_000,
  occurredAt: '2026-12-23T12:00:00.000Z',
  note: 'Seed entry',
  createdAt: '2026-12-23T12:00:00.000Z',
};

const LIST: UsageListResponse = { transactions: [ENTRY], total: 120 };
const EMPTY_LIST: UsageListResponse = { transactions: [], total: 0 };

const ZERO: UsageAggregatesResponse = {
  range: { from: '2026-11-24', to: '2026-12-23', timezone: 'UTC' },
  totals: { costMicroUsd: 0, transactions: 0, tokensPrompt: 0, tokensCompletion: 0 },
  byDay: [],
  byModel: [],
  byProvider: [],
};

describe('UsagePage', () => {
  const userSignal = signal<AuthUser | null>(USER).asReadonly();
  const usageMock = {
    loadAggregates: vi.fn(),
    loadTransactions: vi.fn(),
    exportUrl: vi.fn(
      (query: UsageRangeQuery) => `http://api/usage/export.csv?from=${query.from}&to=${query.to}`,
    ),
  };

  beforeEach(async () => {
    usageMock.loadAggregates = vi.fn(async () => AGGREGATES);
    usageMock.loadTransactions = vi.fn(async () => LIST);
    usageMock.exportUrl = vi.fn(
      (query: UsageRangeQuery) => `http://api/usage/export.csv?from=${query.from}&to=${query.to}`,
    );
    await TestBed.configureTestingModule({
      imports: [UsagePage],
      providers: [
        provideRouter([]),
        { provide: UsageService, useValue: usageMock },
        { provide: AuthService, useValue: { user: userSignal } },
      ],
    }).compileComponents();
  });

  const render = async () => {
    const fixture = TestBed.createComponent(UsagePage);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const flush = async (fixture: ReturnType<typeof TestBed.createComponent<UsagePage>>) => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const findButton = (el: HTMLElement, text: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().includes(text)) as
      HTMLButtonElement | undefined;

  it('loads aggregates and transactions on init and renders live usage with an export link', async () => {
    const { el } = await render();

    expect(usageMock.loadAggregates).toHaveBeenCalledTimes(1);
    expect(usageMock.loadTransactions).toHaveBeenCalledTimes(1);
    const aggQuery = usageMock.loadAggregates.mock.calls[0][0] as UsageRangeQuery;
    expect(usageMock.loadTransactions).toHaveBeenCalledWith({
      from: aggQuery.from,
      to: aggQuery.to,
      limit: 50,
      offset: 0,
    });
    expect(el.textContent).toContain('$13.75');
    expect(el.textContent).toContain('gpt-test');
    expect(el.textContent).toContain('Unattributed');
    expect(el.textContent).toContain('Dec 23');
    expect(el.textContent).toContain('openrouter');
    expect(el.textContent).toContain('Seed entry');
    expect(el.querySelector('a[href^="http://api/usage/export.csv?from="]')).not.toBeNull();
    // By-provider stays compact ("Tx"); By-model scrolls horizontally inside its
    // card like the transactions ledger and keeps the full "Transactions" header.
    const headers = [...el.querySelectorAll('th')].map((th) => th.textContent?.trim());
    expect(headers.filter((text) => text === 'Tx')).toHaveLength(1);
    expect(headers.filter((text) => text === 'Transactions')).toHaveLength(1);
    const byModelTable = [...el.querySelectorAll('table')].find((table) =>
      table.textContent?.includes('gpt-test'),
    );
    expect(byModelTable?.closest('.overflow-x-auto')).not.toBeNull();
    expect(byModelTable?.className).toContain('min-w-[420px]');
  });

  it('switches to the 90-day preset via the real button and resets pagination', async () => {
    const { fixture, el } = await render();

    const next = findButton(el, 'Next');
    expect(next).not.toBeUndefined();
    next!.click();
    await flush(fixture);
    expect(usageMock.loadTransactions).toHaveBeenLastCalledWith(
      expect.objectContaining({ offset: 50 }),
    );

    const ninety = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === '90d');
    expect(ninety).not.toBeUndefined();
    ninety!.click();
    await flush(fixture);

    const aggQuery = usageMock.loadAggregates.mock.calls.at(-1)![0] as UsageRangeQuery;
    const listQuery = usageMock.loadTransactions.mock.calls.at(-1)![0] as {
      from: string;
      to: string;
      limit: number;
      offset: number;
    };
    const fromMs = Date.parse(`${aggQuery.from}T00:00:00.000Z`);
    const toMs = Date.parse(`${aggQuery.to}T00:00:00.000Z`);
    expect(Math.round((toMs - fromMs) / 86_400_000) + 1).toBe(90);
    expect(listQuery.from).toBe(aggQuery.from);
    expect(listQuery.to).toBe(aggQuery.to);
    expect(listQuery.offset).toBe(0);
  });

  it('paginates 50 per page with Previous disabled on the first page and Next advancing', async () => {
    const { fixture, el } = await render();

    const previous = findButton(el, 'Previous');
    expect(previous).not.toBeUndefined();
    expect(previous!.disabled).toBe(true);
    expect(el.textContent).toContain('1–50 of 120');

    const next = findButton(el, 'Next');
    next!.click();
    await flush(fixture);

    expect(usageMock.loadTransactions).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 50, offset: 50 }),
    );
    expect(el.textContent).toContain('51–100 of 120');
    expect(findButton(el, 'Previous')!.disabled).toBe(false);
  });

  it('shows the empty state with a settings link while keeping preset buttons', async () => {
    usageMock.loadAggregates = vi.fn(async () => ZERO);
    usageMock.loadTransactions = vi.fn(async () => EMPTY_LIST);
    const { el } = await render();

    expect(el.textContent).toContain('No usage in this range');
    expect(el.querySelector('a[href="/dashboard/settings"]')).not.toBeNull();
    for (const label of ['7d', '30d', '90d']) {
      expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === label)).toBe(
        true,
      );
    }
  });

  it('shows the API error message and retries both loaders', async () => {
    let calls = 0;
    usageMock.loadAggregates = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw { error: { message: 'Usage unavailable' }, status: 500 };
      return AGGREGATES;
    });
    const { fixture, el } = await render();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Usage unavailable');
    expect(usageMock.loadAggregates).toHaveBeenCalledTimes(1);
    expect(usageMock.loadTransactions).toHaveBeenCalledTimes(1);

    const retry = findButton(el, 'Retry');
    expect(retry).not.toBeUndefined();
    retry!.click();
    await flush(fixture);

    expect(usageMock.loadAggregates).toHaveBeenCalledTimes(2);
    expect(usageMock.loadTransactions).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('$13.75');
  });

  it('reverts the active preset and keeps previous data when a preset reload fails', async () => {
    const { fixture, el } = await render();
    usageMock.loadAggregates = vi.fn(async () => {
      throw { error: { message: 'Range failed' }, status: 500 };
    });

    const ninety = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === '90d');
    ninety!.click();
    await flush(fixture);

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Range failed');
    expect(
      [...el.querySelectorAll('button')]
        .find((b) => b.textContent?.trim() === '30d')
        ?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      [...el.querySelectorAll('button')]
        .find((b) => b.textContent?.trim() === '90d')
        ?.getAttribute('aria-pressed'),
    ).toBe('false');
    expect(el.textContent).toContain('$13.75');
  });

  it('ignores an out-of-order response so the newest preset stays displayed', async () => {
    let calls = 0;
    const pending: Array<(value: UsageAggregatesResponse) => void> = [];
    usageMock.loadAggregates = vi.fn((_query: UsageRangeQuery) => {
      calls += 1;
      if (calls === 1) return Promise.resolve(AGGREGATES);
      return new Promise<UsageAggregatesResponse>((resolve) => pending.push(resolve));
    });
    const { fixture, el } = await render();

    const button = (label: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
    button('90d').click();
    button('7d').click();
    expect(pending).toHaveLength(2);

    // Newest preset (7d) resolves first; stale 90d response arrives later and must be ignored.
    pending[1]!({
      ...AGGREGATES,
      range: { from: '2026-12-17', to: '2026-12-23', timezone: 'UTC' },
    });
    await flush(fixture);
    pending[0]!({
      ...AGGREGATES,
      range: { from: '2026-09-25', to: '2026-12-23', timezone: 'UTC' },
      totals: { ...AGGREGATES.totals, costMicroUsd: 99_000_000 },
    });
    await flush(fixture);

    expect(el.textContent).toContain('2026-12-17 → 2026-12-23');
    expect(el.textContent).not.toContain('$99.00');
    expect(button('7d').getAttribute('aria-pressed')).toBe('true');
  });
});
