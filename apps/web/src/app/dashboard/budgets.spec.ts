import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  usdToMicroUsd,
  type AlertEvent,
  type AuthUser,
  type Budget,
  type BudgetStatus,
  type CreateBudgetInput,
  type UpdateBudgetInput,
} from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { AlertsService } from '../budgets/alerts.service';
import { BudgetsService } from '../budgets/budgets.service';
import { BudgetsPage } from './budgets';

const testEmail = ['qa', 'example.com'].join('@');

const TOTAL_BUDGET: Budget = {
  id: '6a1d3f9b-2c4e-4d6f-8a70-9b1c2d3e4f50',
  name: 'Total monthly',
  scope: 'total',
  scopeRef: null,
  period: 'monthly',
  limitMicroUsd: 100_000_000,
  thresholds: [50, 80, 100],
  isActive: true,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

const PROVIDER_BUDGET: Budget = {
  id: '7b2e4a0c-3d5f-4e7a-9b81-0c2d3e4f5a61',
  name: 'OpenRouter weekly',
  scope: 'provider',
  scopeRef: 'openrouter',
  period: 'weekly',
  limitMicroUsd: 10_000_000,
  thresholds: [50, 80],
  isActive: true,
  createdAt: '2026-12-25T10:05:00.000Z',
  updatedAt: '2026-12-25T10:05:00.000Z',
};

const OVER_BUDGET: Budget = {
  id: '8c3f5b1d-4e6a-4f8b-ac92-1d3e4f5a6b72',
  name: 'AI tools monthly',
  scope: 'category',
  scopeRef: 'ai_tool',
  period: 'monthly',
  limitMicroUsd: 10_000_000,
  thresholds: [50, 80, 100],
  isActive: true,
  createdAt: '2026-12-25T10:10:00.000Z',
  updatedAt: '2026-12-25T10:10:00.000Z',
};

const INACTIVE_BUDGET: Budget = {
  id: '9d4a6c2e-5f7b-4a9c-bd03-2e4f5a6b7c83',
  name: 'Paused ads',
  scope: 'total',
  scopeRef: null,
  period: 'monthly',
  limitMicroUsd: 50_000_000,
  thresholds: [50, 80, 100],
  isActive: false,
  createdAt: '2026-12-25T10:15:00.000Z',
  updatedAt: '2026-12-25T10:15:00.000Z',
};

const TOTAL_STATUS: BudgetStatus = {
  budget: TOTAL_BUDGET,
  periodKey: '2026-12',
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  spentMicroUsd: 85_000_000,
  remainingMicroUsd: 15_000_000,
  pctUsed: 85,
  thresholdsCrossed: [50, 80],
  nextThresholdPct: 100,
  status: 'warning',
};

const PROVIDER_STATUS: BudgetStatus = {
  budget: PROVIDER_BUDGET,
  periodKey: '2026-W52',
  periodStart: '2026-12-21',
  periodEnd: '2026-12-27',
  spentMicroUsd: 2_000_000,
  remainingMicroUsd: 8_000_000,
  pctUsed: 20,
  thresholdsCrossed: [],
  nextThresholdPct: 50,
  status: 'ok',
};

const OVER_STATUS: BudgetStatus = {
  budget: OVER_BUDGET,
  periodKey: '2026-12',
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  spentMicroUsd: 40_000_000,
  remainingMicroUsd: -30_000_000,
  pctUsed: 400,
  thresholdsCrossed: [50, 80, 100],
  nextThresholdPct: null,
  status: 'over',
};

const INACTIVE_STATUS: BudgetStatus = {
  budget: INACTIVE_BUDGET,
  periodKey: '2026-12',
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  spentMicroUsd: 5_000_000,
  remainingMicroUsd: 45_000_000,
  pctUsed: 10,
  thresholdsCrossed: [],
  nextThresholdPct: 50,
  status: 'ok',
};

const TOTAL_ALERT: AlertEvent = {
  id: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  budgetId: TOTAL_BUDGET.id,
  budgetName: TOTAL_BUDGET.name,
  thresholdPct: 80,
  periodKey: '2026-12',
  message: 'Total monthly reached 80% of its limit',
  deliveredAt: '2026-12-25T01:15:00.000Z',
  createdAt: '2026-12-25T01:15:00.000Z',
};

const OVER_ALERT: AlertEvent = {
  id: '1b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e',
  budgetId: OVER_BUDGET.id,
  budgetName: OVER_BUDGET.name,
  thresholdPct: 100,
  periodKey: '2026-12',
  message: 'AI tools monthly reached 100% of its limit',
  deliveredAt: '2026-12-25T02:30:00.000Z',
  createdAt: '2026-12-25T02:30:00.000Z',
};

describe('BudgetsPage', () => {
  const budgetsSignal = signal<Budget[]>([]);
  const statusesSignal = signal<BudgetStatus[]>([]);
  const budgetsLoadingSignal = signal(false);
  const alertsSignal = signal<AlertEvent[]>([]);
  const alertsLoadingSignal = signal(false);
  const userSignal = signal<AuthUser | null>({
    id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
    email: testEmail,
    currency: 'usd',
    timezone: 'Pacific/Auckland',
  });

  const budgetsMock = {
    budgets: budgetsSignal.asReadonly(),
    statuses: statusesSignal.asReadonly(),
    loading: budgetsLoadingSignal.asReadonly(),
    load: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };
  const alertsMock = {
    alerts: alertsSignal.asReadonly(),
    loading: alertsLoadingSignal.asReadonly(),
    load: vi.fn(),
    dropBudget: vi.fn(),
  };
  const authMock = {
    user: userSignal.asReadonly(),
  };

  beforeEach(async () => {
    budgetsSignal.set([]);
    statusesSignal.set([]);
    budgetsLoadingSignal.set(false);
    alertsSignal.set([]);
    alertsLoadingSignal.set(false);

    budgetsMock.load = vi.fn(async () => {});
    budgetsMock.create = vi.fn(async (input: CreateBudgetInput) => {
      const created: Budget = { ...TOTAL_BUDGET, name: input.name };
      budgetsSignal.update((list) => [...list, created]);
      return created;
    });
    budgetsMock.update = vi.fn(async (id: string, patch: UpdateBudgetInput) => {
      const base = budgetsSignal().find((budget) => budget.id === id) ?? TOTAL_BUDGET;
      const updated: Budget = {
        ...base,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.scope !== undefined ? { scope: patch.scope } : {}),
        ...(patch.scopeRef !== undefined ? { scopeRef: patch.scopeRef } : {}),
        ...(patch.period !== undefined ? { period: patch.period } : {}),
        ...(patch.limitUsd !== undefined ? { limitMicroUsd: usdToMicroUsd(patch.limitUsd) } : {}),
        ...(patch.thresholds !== undefined ? { thresholds: patch.thresholds } : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      };
      budgetsSignal.update((list) => list.map((budget) => (budget.id === id ? updated : budget)));
      return updated;
    });
    budgetsMock.remove = vi.fn(async (id: string) => {
      budgetsSignal.update((list) => list.filter((budget) => budget.id !== id));
      statusesSignal.update((list) => list.filter((status) => status.budget.id !== id));
    });
    alertsMock.load = vi.fn(async () => {});
    alertsMock.dropBudget = vi.fn((budgetId: string) => {
      alertsSignal.update((list) => list.filter((alert) => alert.budgetId !== budgetId));
    });

    await TestBed.configureTestingModule({
      imports: [BudgetsPage],
      providers: [
        provideRouter([]),
        { provide: BudgetsService, useValue: budgetsMock },
        { provide: AlertsService, useValue: alertsMock },
        { provide: AuthService, useValue: authMock },
      ],
    }).compileComponents();
  });

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
  });

  const render = async () => {
    const fixture = TestBed.createComponent(BudgetsPage);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const flush = async (fixture: ComponentFixture<BudgetsPage>) => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const buttonByText = (root: ParentNode, text: string): HTMLButtonElement =>
    [...root.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === text,
    ) as HTMLButtonElement;

  const setInput = (el: HTMLElement, selector: string, value: string) => {
    const input = el.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  it('renders empty budgets + empty alert history, no placeholder copy, and loads on init', async () => {
    const { el } = await render();
    expect(budgetsMock.load).toHaveBeenCalled();
    expect(alertsMock.load).toHaveBeenCalled();
    expect(el.textContent).toContain('Budgets');
    expect(el.textContent).toContain('No budgets yet');
    expect(el.textContent).toContain('Add your first budget');
    expect(el.textContent).toContain('No alerts yet');
    expect(el.textContent).not.toContain('Wiring in Phase 4');
  });

  it('renders budget cards with progress meter, status badge, remaining/over, thresholds, period and scope labels', async () => {
    budgetsSignal.set([TOTAL_BUDGET, PROVIDER_BUDGET, OVER_BUDGET, INACTIVE_BUDGET]);
    statusesSignal.set([TOTAL_STATUS, PROVIDER_STATUS, OVER_STATUS, INACTIVE_STATUS]);
    const { el } = await render();

    expect(el.querySelectorAll('cg-progress-bar')).toHaveLength(4);
    expect(el.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).toBe(
      'Total monthly budget usage',
    );
    expect([...el.querySelectorAll('cg-badge')].map((badge) => badge.textContent?.trim())).toEqual([
      'Warning',
      'On track',
      'Over budget',
      'Inactive',
    ]);

    expect(el.textContent).toContain('$85.00');
    expect(el.textContent).toContain('$100.00');
    expect(el.textContent).toContain('85%');
    expect(el.textContent).toContain('$15.00 remaining');
    expect(el.textContent).toContain('$30.00 over');
    expect(el.textContent).toContain('400%');
    expect(el.textContent).toContain('Provider · OpenRouter');
    expect(el.textContent).toContain('Weekly');
    expect(el.textContent).toContain('Category · AI tool');
    expect(el.textContent).toContain('Next alert 100%');
    expect(el.textContent).toContain('All thresholds crossed');
    expect(el.textContent).toContain('Thresholds 50, 80, 100');
    expect(el.textContent).toContain('Dec 1 – Dec 31 (2026-12)');
    expect(el.textContent).toContain('Dec 21 – Dec 27 (2026-W52)');
    // Inactive budgets still show their numbers alongside the neutral badge.
    expect(el.textContent).toContain('Paused ads');
    expect(el.textContent).toContain('$45.00 remaining');
  });

  it('shows inline budget error banner with Retry and hides cards on failed first load; Retry recovers', async () => {
    budgetsMock.load = vi.fn(async () => {
      throw { status: 500, error: { message: 'QA budget failure' } };
    });
    const { fixture, el } = await render();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('QA budget failure');
    expect(el.textContent).not.toContain('No budgets yet');
    expect(el.textContent).not.toContain('Add your first budget');
    expect(el.textContent).not.toContain('Total monthly');

    budgetsMock.load = vi.fn(async () => {
      budgetsSignal.set([TOTAL_BUDGET]);
      statusesSignal.set([TOTAL_STATUS]);
    });
    buttonByText(el, 'Retry').click();
    await flush(fixture);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('Total monthly');
    expect(el.textContent).toContain('Warning');
    expect(el.textContent).toContain('$15.00 remaining');
  });

  it('shows alert history error inline without hiding budget cards; Retry recovers', async () => {
    budgetsSignal.set([TOTAL_BUDGET]);
    statusesSignal.set([TOTAL_STATUS]);
    alertsMock.load = vi.fn(async () => {
      throw { status: 500, error: { message: 'Alert history unavailable' } };
    });
    const { fixture, el } = await render();
    expect(el.textContent).toContain('Total monthly');
    expect(el.textContent).toContain('Warning');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Alert history unavailable');

    alertsMock.load = vi.fn(async () => {
      alertsSignal.set([TOTAL_ALERT]);
    });
    buttonByText(el, 'Retry').click();
    await flush(fixture);
    expect(alertsMock.load).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.querySelector('table')).not.toBeNull();
    expect(el.textContent).toContain('Total monthly reached 80% of its limit');
  });

  it('renders alert history rows (when, budget name, threshold, period, message)', async () => {
    alertsSignal.set([TOTAL_ALERT, OVER_ALERT]);
    const { el } = await render();
    const headers = [...el.querySelectorAll('thead th')].map((th) => th.textContent?.trim());
    expect(headers).toEqual(['When', 'Budget', 'Threshold', 'Period', 'Message']);
    expect(el.querySelector('.overflow-x-auto table')?.className).toContain('min-w-[560px]');
    const rows = [...el.querySelectorAll('tbody tr')].map((row) => row.textContent ?? '');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Dec 25, 14:15');
    expect(rows[0]).toContain('Total monthly');
    expect(rows[0]).toContain('80%');
    expect(rows[0]).toContain('2026-12');
    expect(rows[0]).toContain('Total monthly reached 80% of its limit');
    expect(rows[1]).toContain('Dec 25, 15:30');
    expect(rows[1]).toContain('AI tools monthly');
    expect(rows[1]).toContain('100%');
    expect(rows[1]).toContain('AI tools monthly reached 100% of its limit');
  });

  it('opens create dialog, submits parsed payload, shows notice and closes', async () => {
    const { fixture, el } = await render();
    buttonByText(el, 'Add budget').click();
    await flush(fixture);
    expect(el.querySelector('dialog[open]')?.textContent).toContain('Add budget');

    setInput(el, 'input[name="name"]', 'Total monthly');
    setInput(el, 'input[name="limitUsd"]', '100');
    (el.querySelector('dialog[open] button[type="submit"]') as HTMLButtonElement).click();
    await flush(fixture);

    expect(budgetsMock.create).toHaveBeenCalledWith({
      name: 'Total monthly',
      scope: 'total',
      scopeRef: null,
      period: 'monthly',
      limitUsd: '100',
      thresholds: [50, 80, 100],
      isActive: true,
    });
    expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved “Total monthly”.');
    expect(el.querySelector('dialog[open]')).toBeNull();
  });

  it('edit opens prefilled dialog and PATCHes changed fields; no-op closes without request', async () => {
    budgetsSignal.set([TOTAL_BUDGET]);
    statusesSignal.set([TOTAL_STATUS]);
    const { fixture, el } = await render();

    (el.querySelector('[aria-label="Edit Total monthly"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(el.querySelector('dialog[open]')?.textContent).toContain('Edit budget');
    expect((el.querySelector('input[name="name"]') as HTMLInputElement).value).toBe(
      'Total monthly',
    );
    expect((el.querySelector('input[name="limitUsd"]') as HTMLInputElement).value).toBe('100');
    expect((el.querySelector('input[name="thresholds"]') as HTMLInputElement).value).toBe(
      '50, 80, 100',
    );
    buttonByText(el.querySelector('dialog[open]') as HTMLElement, 'Save changes').click();
    await flush(fixture);
    expect(budgetsMock.update).not.toHaveBeenCalled();
    expect(el.querySelector('dialog[open]')).toBeNull();

    (el.querySelector('[aria-label="Edit Total monthly"]') as HTMLButtonElement).click();
    await flush(fixture);
    setInput(el, 'input[name="name"]', 'Renamed');
    buttonByText(el.querySelector('dialog[open]') as HTMLElement, 'Save changes').click();
    await flush(fixture);
    expect(budgetsMock.update).toHaveBeenCalledWith(TOTAL_BUDGET.id, { name: 'Renamed' });
    expect(el.querySelector('dialog[open]')).toBeNull();
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Saved “Renamed”.');
  });

  it('save failure surfaces API message in dialog and keeps it open', async () => {
    budgetsMock.create = vi.fn(async () => {
      throw { status: 400, error: { message: 'scopeRef must be null for a total budget' } };
    });
    const { fixture, el } = await render();
    buttonByText(el, 'Add budget').click();
    await flush(fixture);
    setInput(el, 'input[name="name"]', 'Total monthly');
    setInput(el, 'input[name="limitUsd"]', '100');
    (el.querySelector('dialog[open] button[type="submit"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(el.querySelector('dialog[open]')).not.toBeNull();
    expect(el.querySelector('dialog[open] [role="alert"]')?.textContent).toContain(
      'scopeRef must be null for a total budget',
    );
  });

  it('toggle Active calls update({ isActive }) and shows notice', async () => {
    budgetsSignal.set([TOTAL_BUDGET]);
    statusesSignal.set([TOTAL_STATUS]);
    const { fixture, el } = await render();
    (el.querySelector('[aria-label="Deactivate Total monthly"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(budgetsMock.update).toHaveBeenCalledWith(TOTAL_BUDGET.id, { isActive: false });
    expect(el.querySelector('[role="status"]')?.textContent).toContain(
      'Deactivated “Total monthly”.',
    );
    expect(el.querySelector('[aria-label="Activate Total monthly"]')).not.toBeNull();
  });

  it('toggle failure sets the page error banner', async () => {
    budgetsSignal.set([TOTAL_BUDGET]);
    statusesSignal.set([TOTAL_STATUS]);
    budgetsMock.update = vi.fn(async () => {
      throw { status: 500, error: { message: 'Budget update failed' } };
    });
    const { fixture, el } = await render();
    (el.querySelector('[aria-label="Deactivate Total monthly"]') as HTMLButtonElement).click();
    await flush(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Budget update failed');
    expect(
      (el.querySelector('[aria-label="Deactivate Total monthly"]') as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('delete confirm dialog cancel does not call remove; confirm calls remove, drops alert rows, shows notice', async () => {
    budgetsSignal.set([TOTAL_BUDGET, OVER_BUDGET]);
    statusesSignal.set([TOTAL_STATUS, OVER_STATUS]);
    alertsSignal.set([TOTAL_ALERT, OVER_ALERT]);
    const { fixture, el } = await render();

    (el.querySelector('[aria-label="Delete Total monthly"]') as HTMLButtonElement).click();
    await flush(fixture);
    const dialog = el.querySelector('dialog[open]') as HTMLElement;
    expect(dialog.textContent).toContain('Delete Total monthly');
    expect(dialog.textContent).toContain('removes the budget and its alert history');
    buttonByText(dialog, 'Cancel').click();
    await flush(fixture);
    expect(budgetsMock.remove).not.toHaveBeenCalled();
    expect(el.querySelector('dialog[open]')).toBeNull();
    expect(el.textContent).toContain('Total monthly reached 80% of its limit');

    (el.querySelector('[aria-label="Delete Total monthly"]') as HTMLButtonElement).click();
    await flush(fixture);
    buttonByText(el.querySelector('dialog[open]') as HTMLElement, 'Delete budget').click();
    await flush(fixture);
    expect(budgetsMock.remove).toHaveBeenCalledWith(TOTAL_BUDGET.id);
    expect(alertsMock.dropBudget).toHaveBeenCalledWith(TOTAL_BUDGET.id);
    expect(alertsMock.load).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Deleted “Total monthly”.');
    expect(el.querySelector('dialog[open]')).toBeNull();
    expect(el.textContent).not.toContain('Total monthly reached 80% of its limit');
    expect(el.textContent).toContain('AI tools monthly reached 100% of its limit');
  });

  it('missing status after mutation renders Status unavailable fallback with Retry', async () => {
    budgetsSignal.set([TOTAL_BUDGET]);
    const { fixture, el } = await render();
    expect(el.textContent).toContain('Status unavailable');
    expect(el.textContent).toContain('Total monthly');

    budgetsMock.load = vi.fn(async () => {
      statusesSignal.set([TOTAL_STATUS]);
    });
    buttonByText(el, 'Retry').click();
    await flush(fixture);
    expect(el.textContent).not.toContain('Status unavailable');
    expect(el.textContent).toContain('Warning');
    expect(el.textContent).toContain('85%');
  });

  it('loading state shows Loading budgets… on initial load', async () => {
    budgetsLoadingSignal.set(true);
    budgetsMock.load = vi.fn(() => new Promise<void>(() => {}));
    const { el } = await render();
    expect(el.textContent).toContain('Loading budgets…');
    expect(el.textContent).not.toContain('No budgets yet');
    expect(el.textContent).not.toContain('Add your first budget');
  });
});
