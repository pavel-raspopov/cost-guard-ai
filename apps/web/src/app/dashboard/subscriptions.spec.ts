import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Subscription, SubscriptionRollupResponse } from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { SubscriptionsPage } from './subscriptions';

const SUB: Subscription = {
  id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
  name: 'Cursor Pro',
  vendor: 'Anysphere',
  category: 'ai_tool',
  priceMicroUsd: 20_000_000,
  monthlyMicroUsd: 20_000_000,
  currency: 'usd',
  billingCycle: 'monthly',
  nextRenewalAt: '2099-01-06T12:00:00.000Z',
  isActive: true,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

const ANNUAL: Subscription = {
  ...SUB,
  id: '4a8c1b55-8b5e-4c73-ad64-af702d0e3b02',
  name: 'Annual SaaS',
  vendor: null,
  category: 'saas',
  priceMicroUsd: 120_000_000,
  monthlyMicroUsd: 10_000_000,
  billingCycle: 'yearly',
  nextRenewalAt: null,
  createdAt: '2026-12-25T11:00:00.000Z',
};

const ROLLUP: SubscriptionRollupResponse = {
  monthlyTotalMicroUsd: 30_000_000,
  activeCount: 2,
  byCategory: [
    { category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 },
    { category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 },
  ],
};

const ZERO_ROLLUP: SubscriptionRollupResponse = {
  monthlyTotalMicroUsd: 0,
  activeCount: 0,
  byCategory: [],
};

describe('SubscriptionsPage', () => {
  const listSignal = signal<Subscription[]>([]);
  const rollupSignal = signal<SubscriptionRollupResponse | null>(null);
  const loadingSignal = signal(false);
  const subsMock = {
    subscriptions: listSignal.asReadonly(),
    rollup: rollupSignal.asReadonly(),
    loading: loadingSignal.asReadonly(),
    load: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    listSignal.set([]);
    rollupSignal.set(null);
    loadingSignal.set(false);
    subsMock.load = vi.fn(async () => {
      rollupSignal.set(ZERO_ROLLUP);
    });
    subsMock.create = vi.fn(async () => SUB);
    subsMock.update = vi.fn(async (id: string, patch: { isActive?: boolean }) => {
      const base = listSignal().find((s) => s.id === id) ?? SUB;
      const updated = { ...base, ...patch };
      listSignal.set([updated]);
      return updated;
    });
    subsMock.remove = vi.fn(async () => {});
    await TestBed.configureTestingModule({
      imports: [SubscriptionsPage],
      providers: [
        { provide: SubscriptionsService, useValue: subsMock },
        {
          provide: AuthService,
          useValue: {
            user: () => ({
              id: 'u',
              email: ['qa', 'example.com'].join('@'),
              currency: 'usd',
              timezone: 'UTC',
            }),
          },
        },
      ],
    }).compileComponents();
  });

  const render = async () => {
    const fixture = TestBed.createComponent(SubscriptionsPage);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const flush = async (fixture: ReturnType<typeof TestBed.createComponent<SubscriptionsPage>>) => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const setInput = (el: HTMLElement, selector: string, value: string) => {
    const input = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
  });

  it('loads on init and shows empty rollup + ledger empty state with CTA', async () => {
    const { el } = await render();
    expect(subsMock.load).toHaveBeenCalled();
    expect(el.textContent).toContain('Subscriptions');
    expect(el.textContent).toContain('Monthly total');
    expect(el.textContent).toContain('$0.00');
    expect(el.textContent).toContain('No active subscriptions yet.');
    expect(el.textContent).toContain('No subscriptions yet');
    expect(el.textContent).toContain('Add your first subscription');
  });

  it('renders the rollup breakdown and ledger rows with labels, money, renewal and badges', async () => {
    listSignal.set([SUB, { ...ANNUAL, isActive: false }]);
    rollupSignal.set(ROLLUP);
    subsMock.load = vi.fn(async () => {});
    const { el } = await render();
    expect(el.textContent).toContain('$30.00');
    expect(el.textContent).toContain('2 active');
    expect(el.textContent).toContain('AI tool');
    expect(el.textContent).toContain('Cursor Pro');
    expect(el.textContent).toContain('Anysphere');
    expect(el.textContent).toContain('AI tool');
    expect(el.textContent).toContain('$120.00');
    expect(el.textContent).toContain('Yearly');
    expect(el.textContent).toContain('Jan 6, 2099');
    expect(el.textContent).toContain('Active');
    expect(el.textContent).toContain('Inactive');
    expect(el.querySelector('table')).not.toBeNull();
    expect(el.querySelector('.overflow-x-auto table')?.className).toContain('min-w-[720px]');
  });

  it('opens the add dialog, submits via the real form button, calls create and closes', async () => {
    const { fixture, el } = await render();
    const addBtn = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Add subscription',
    ) as HTMLButtonElement;
    addBtn.click();
    await flush(fixture);
    expect(el.querySelector('dialog[open]')).not.toBeNull();
    setInput(el, 'input[name="name"]', 'Cursor Pro');
    setInput(el, 'input[name="priceUsd"]', '20.00');
    (el.querySelector('dialog[open] button[type="submit"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(subsMock.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Cursor Pro', priceUsd: '20.00', currency: 'usd' }),
    );
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Saved');
    expect(el.querySelector('dialog[open]')).toBeNull();
  });

  it('shows the API error inside the dialog when create rejects (HttpErrorResponse shape)', async () => {
    subsMock.create = vi.fn(async () => {
      throw { error: { message: 'Name already used' }, status: 400 };
    });
    const { fixture, el } = await render();
    (
      [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Add subscription',
      ) as HTMLButtonElement
    ).click();
    await flush(fixture);
    setInput(el, 'input[name="name"]', 'Cursor Pro');
    setInput(el, 'input[name="priceUsd"]', '20.00');
    (el.querySelector('dialog[open] button[type="submit"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(el.querySelector('dialog[open] [role="alert"]')?.textContent).toContain(
      'Name already used',
    );
  });

  it('opens edit prefilled, submits update and toggles active state via PATCH', async () => {
    listSignal.set([SUB]);
    rollupSignal.set(ROLLUP);
    const { fixture, el } = await render();
    (el.querySelector('[aria-label="Edit Cursor Pro"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect((el.querySelector('input[name="name"]') as HTMLInputElement).value).toBe('Cursor Pro');
    setInput(el, 'input[name="priceUsd"]', '25.00');
    (el.querySelector('dialog[open] button[type="submit"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(subsMock.update).toHaveBeenCalledWith(SUB.id, { priceUsd: '25.00' });

    (el.querySelector('[aria-label="Deactivate Cursor Pro"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(subsMock.update).toHaveBeenCalledWith(SUB.id, { isActive: false });
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Deactivated');
  });

  it('confirms delete before calling remove and allows cancel', async () => {
    listSignal.set([SUB]);
    rollupSignal.set(ROLLUP);
    const { fixture, el } = await render();
    (el.querySelector('[aria-label="Delete Cursor Pro"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(el.querySelector('dialog[open]')?.textContent).toContain('Delete Cursor Pro');
    const cancel = [...el.querySelectorAll('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Cancel',
    ) as HTMLButtonElement;
    cancel.click();
    await flush(fixture);
    expect(subsMock.remove).not.toHaveBeenCalled();

    (el.querySelector('[aria-label="Delete Cursor Pro"]') as HTMLButtonElement).click();
    await flush(fixture);
    const confirm = [...el.querySelectorAll('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Delete subscription',
    ) as HTMLButtonElement;
    confirm.click();
    await flush(fixture);
    expect(subsMock.remove).toHaveBeenCalledWith(SUB.id);
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Deleted');
  });

  it('shows the API error banner + Retry when loading fails without fake zero data, and recovers', async () => {
    subsMock.load = vi.fn(async () => {
      throw { error: { message: 'Subscriptions unavailable' }, status: 500 };
    });
    const { fixture, el } = await render();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Subscriptions unavailable');
    expect(el.textContent).not.toContain('$0.00');
    expect(el.textContent).not.toContain('No subscriptions yet');
    expect(el.textContent).not.toContain('No active subscriptions yet.');
    subsMock.load = vi.fn(async () => {
      rollupSignal.set(ZERO_ROLLUP);
    });
    const retry = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Retry',
    ) as HTMLButtonElement;
    retry.click();
    await flush(fixture);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('$0.00');
    expect(el.textContent).toContain('No subscriptions yet');
  });
});
