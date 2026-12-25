import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AuthUser, UsageAggregatesResponse } from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { UsageService } from '../usage/usage.service';
import { Overview } from './overview';

const USER: AuthUser = {
  id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
  email: ['dev', 'example.com'].join('@'),
  currency: 'usd',
  timezone: 'UTC',
};

const MONTH: UsageAggregatesResponse = {
  range: { from: '2026-12-01', to: '2026-12-23', timezone: 'UTC' },
  totals: { costMicroUsd: 13_750_000, transactions: 2, tokensPrompt: 0, tokensCompletion: 0 },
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

const THIRTY: UsageAggregatesResponse = {
  ...MONTH,
  range: { from: '2026-11-24', to: '2026-12-23', timezone: 'UTC' },
};

const ZERO: UsageAggregatesResponse = {
  range: { from: '2026-12-01', to: '2026-12-23', timezone: 'UTC' },
  totals: { costMicroUsd: 0, transactions: 0, tokensPrompt: 0, tokensCompletion: 0 },
  byDay: [],
  byModel: [],
  byProvider: [],
};

const ROLLUP = {
  monthlyTotalMicroUsd: 30_000_000,
  activeCount: 2,
  byCategory: [
    { category: 'ai_tool' as const, count: 1, monthlyMicroUsd: 20_000_000 },
    { category: 'saas' as const, count: 1, monthlyMicroUsd: 10_000_000 },
  ],
};
const EMPTY_ROLLUP = { monthlyTotalMicroUsd: 0, activeCount: 0, byCategory: [] };

describe('Overview', () => {
  const userSignal = signal<AuthUser | null>(USER).asReadonly();
  const usageMock = {
    loadAggregates: vi.fn(),
  };
  const rollupSignal = signal<typeof ROLLUP | null>(ROLLUP);
  const subsMock = {
    rollup: rollupSignal.asReadonly(),
    load: vi.fn(async () => {}),
  };

  beforeEach(async () => {
    usageMock.loadAggregates = vi.fn();
    rollupSignal.set(ROLLUP);
    subsMock.load = vi.fn(async () => {});
    await TestBed.configureTestingModule({
      imports: [Overview],
      providers: [
        provideRouter([]),
        { provide: UsageService, useValue: usageMock },
        { provide: SubscriptionsService, useValue: subsMock },
        { provide: AuthService, useValue: { user: userSignal } },
      ],
    }).compileComponents();
  });

  const render = async () => {
    const fixture = TestBed.createComponent(Overview);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const flush = async (fixture: ReturnType<typeof TestBed.createComponent<Overview>>) => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('loads month and 30-day aggregates and renders live cards, not mocks', async () => {
    usageMock.loadAggregates = vi.fn(async (query) =>
      query.from === MONTH.range.from ? MONTH : THIRTY,
    );
    const { el } = await render();

    expect(usageMock.loadAggregates).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('$13.75');
    expect(el.textContent).toContain('2 transactions');
    expect(el.textContent).toContain('gpt-test');
    expect(el.textContent).toContain('$11.25');
    expect(el.textContent).toContain('Unattributed');
    expect(el.textContent).toContain('No budget yet');
    expect(subsMock.load).toHaveBeenCalled();
    expect(el.textContent).toContain('$30.00');
    expect(el.textContent).toContain('2 active');
    expect(el.textContent).toContain('AI tool');
    expect(el.querySelector('a[href="/dashboard/subscriptions"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Subscriptions arrive in Phase 3');
    expect(
      el.querySelector('cg-chart-line svg[aria-label="Daily spend, last 30 days"]'),
    ).not.toBeNull();
    expect(el.textContent).not.toContain('$96.41');
    expect(el.textContent).not.toContain('Month vs budget');
  });

  it('shows the empty state with a settings link when there is no usage, and still renders the live subscriptions card', async () => {
    usageMock.loadAggregates = vi.fn(async () => ZERO);
    const { el } = await render();

    expect(el.textContent).toContain('No usage yet');
    expect(el.querySelector('a[href="/dashboard/settings"]')).not.toBeNull();
    expect(el.textContent).toContain('$30.00');
    expect(el.textContent).toContain('2 active');
    expect(el.textContent).toContain('AI tool');
    expect(el.querySelector('a[href="/dashboard/subscriptions"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Subscriptions arrive in Phase 3');
  });

  it('keeps usage cards when subscriptions load fails and retries only subscriptions', async () => {
    usageMock.loadAggregates = vi.fn(async (query) =>
      query.from === MONTH.range.from ? MONTH : THIRTY,
    );
    rollupSignal.set(null);
    subsMock.load = vi.fn(async () => {
      throw { error: { message: 'Subscriptions unavailable' }, status: 500 };
    });
    const { fixture, el } = await render();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Subscriptions unavailable');
    expect(el.textContent).toContain('$13.75');
    expect(el.textContent).toContain('No budget yet');
    expect(el.textContent).not.toContain('No subscriptions yet.');

    rollupSignal.set(ROLLUP);
    subsMock.load = vi.fn(async () => {});
    const retry = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Retry',
    ) as HTMLButtonElement;
    expect(retry).not.toBeNull();
    retry.click();
    await flush(fixture);

    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('$30.00');
    expect(el.textContent).toContain('2 active');
    expect(usageMock.loadAggregates).toHaveBeenCalledTimes(2);
  });

  it('shows the subscriptions empty state with a link when no active subscriptions exist', async () => {
    usageMock.loadAggregates = vi.fn(async (query) =>
      query.from === MONTH.range.from ? MONTH : THIRTY,
    );
    rollupSignal.set(EMPTY_ROLLUP);
    const { el } = await render();
    expect(el.textContent).toContain('No active subscriptions');
    expect(el.querySelector('a[href="/dashboard/subscriptions"]')).not.toBeNull();
    expect(el.textContent).toContain('Add your first subscription');
  });

  it('shows the API error message and recovers on Retry', async () => {
    let calls = 0;
    usageMock.loadAggregates = vi.fn(async (query) => {
      calls += 1;
      if (calls <= 2) throw { error: { message: 'Usage unavailable' }, status: 500 };
      return query.from === MONTH.range.from ? MONTH : THIRTY;
    });
    const { fixture, el } = await render();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Usage unavailable');

    const retry = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Retry'),
    ) as HTMLButtonElement;
    expect(retry).not.toBeNull();
    retry.click();
    await flush(fixture);

    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('$13.75');
  });
});
