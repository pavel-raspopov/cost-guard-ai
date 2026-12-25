import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { Budget, CreateBudgetInput, UpdateBudgetInput } from '@costguard/shared';
import { BudgetFormDialog } from './budget-form';

const TOTAL_BUDGET: Budget = {
  id: '9c1d2e3f-4a5b-4c6d-8e7f-8a9b0c1d2e3f',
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
  id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
  name: 'OpenRouter weekly',
  scope: 'provider',
  scopeRef: 'openrouter',
  period: 'weekly',
  limitMicroUsd: 10_000_000,
  thresholds: [50, 80],
  isActive: false,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

@Component({
  imports: [BudgetFormDialog],
  template: `
    <cg-budget-form
      [open]="open()"
      [budget]="budget()"
      [saving]="saving()"
      [error]="error()"
      (submitted)="submitted.push($event)"
      (cancelled)="cancelledCount = cancelledCount + 1"
    />
  `,
})
class Host {
  readonly open = signal(true);
  readonly budget = signal<Budget | null>(null);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly submitted: (CreateBudgetInput | UpdateBudgetInput)[] = [];
  cancelledCount = 0;
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

describe('BudgetFormDialog', () => {
  type Fixture = ComponentFixture<Host>;

  const render = async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const setValue = (fixture: Fixture, el: HTMLElement, selector: string, value: string) => {
    const control = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    control.value = value;
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  };

  const setSelect = (fixture: Fixture, el: HTMLElement, selector: string, value: string) => {
    const select = el.querySelector(selector) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  };

  const setActive = (fixture: Fixture, el: HTMLElement, checked: boolean) => {
    const checkbox = el.querySelector('input[name="isActive"]') as HTMLInputElement;
    checkbox.checked = checked;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  };

  const submit = async (fixture: Fixture, el: HTMLElement) => {
    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const renderEdit = async (budget: Budget) => {
    const { fixture, el } = await render();
    fixture.componentInstance.budget.set(budget);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el };
  };

  it('shows create defaults (total, monthly, thresholds 50, 80, 100, active) and hides the scope-ref select', async () => {
    const { el } = await render();
    expect(el.querySelector('h2')?.textContent).toContain('Add budget');
    expect((el.querySelector('input[name="name"]') as HTMLInputElement).value).toBe('');
    expect((el.querySelector('select[name="scope"]') as HTMLSelectElement).value).toBe('total');
    expect((el.querySelector('select[name="period"]') as HTMLSelectElement).value).toBe('monthly');
    expect((el.querySelector('input[name="limitUsd"]') as HTMLInputElement).value).toBe('');
    expect((el.querySelector('input[name="thresholds"]') as HTMLInputElement).value).toBe(
      '50, 80, 100',
    );
    expect((el.querySelector('input[name="isActive"]') as HTMLInputElement).checked).toBe(true);
    expect(el.querySelector('select[name="scopeRef"]')).toBeNull();
    expect(el.querySelector('button[type="submit"]')?.textContent).toContain('Create budget');
    const scopeLabels = [...el.querySelectorAll('select[name="scope"] option')].map((option) =>
      option.textContent?.trim(),
    );
    expect(scopeLabels).toEqual(['All spend', 'Provider', 'Category']);
  });

  it('validates empty name and limit client-side with friendly alerts and emits nothing', async () => {
    const { fixture, el } = await render();
    await submit(fixture, el);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Enter a name');
    expect(fixture.componentInstance.submitted).toEqual([]);

    setValue(fixture, el, 'input[name="name"]', 'Total monthly');
    await submit(fixture, el);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Enter a limit greater than 0',
    );
    expect(fixture.componentInstance.submitted).toEqual([]);
  });

  it('creates a total budget with the shared-schema payload (thresholds sorted)', async () => {
    const { fixture, el } = await render();
    setValue(fixture, el, 'input[name="name"]', 'Total monthly');
    setValue(fixture, el, 'input[name="limitUsd"]', '100');
    setValue(fixture, el, 'input[name="thresholds"]', '100, 50, 80');
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([
      {
        name: 'Total monthly',
        scope: 'total',
        scopeRef: null,
        period: 'monthly',
        limitUsd: '100',
        thresholds: [50, 80, 100],
        isActive: true,
      },
    ]);
  });

  it('provider scope shows provider select, switches ref, and emits scopeRef', async () => {
    const { fixture, el } = await render();
    setSelect(fixture, el, 'select[name="scope"]', 'provider');
    const ref = el.querySelector('select[name="scopeRef"]') as HTMLSelectElement;
    expect(ref).not.toBeNull();
    expect(ref.value).toBe('openrouter');
    expect([...ref.querySelectorAll('option')].map((option) => option.textContent?.trim())).toEqual(
      ['OpenRouter', 'OpenAI', 'Anthropic'],
    );
    setSelect(fixture, el, 'select[name="scopeRef"]', 'openai');
    setValue(fixture, el, 'input[name="name"]', 'OpenAI monthly');
    setValue(fixture, el, 'input[name="limitUsd"]', '50');
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([
      {
        name: 'OpenAI monthly',
        scope: 'provider',
        scopeRef: 'openai',
        period: 'monthly',
        limitUsd: '50',
        thresholds: [50, 80, 100],
        isActive: true,
      },
    ]);
  });

  it('category scope defaults to ai_tool and lists category labels', async () => {
    const { fixture, el } = await render();
    setSelect(fixture, el, 'select[name="scope"]', 'category');
    const ref = el.querySelector('select[name="scopeRef"]') as HTMLSelectElement;
    expect(ref).not.toBeNull();
    expect(ref.value).toBe('ai_tool');
    expect([...ref.querySelectorAll('option')].map((option) => option.value)).toEqual([
      'ai_tool',
      'hosting',
      'saas',
      'other',
    ]);
    expect([...ref.querySelectorAll('option')].map((option) => option.textContent?.trim())).toEqual(
      ['AI tool', 'Hosting', 'SaaS', 'Other'],
    );
    setValue(fixture, el, 'input[name="name"]', 'AI tools monthly');
    setValue(fixture, el, 'input[name="limitUsd"]', '25');
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([
      {
        name: 'AI tools monthly',
        scope: 'category',
        scopeRef: 'ai_tool',
        period: 'monthly',
        limitUsd: '25',
        thresholds: [50, 80, 100],
        isActive: true,
      },
    ]);
  });

  it('rejects invalid threshold strings (abc, 101, duplicates, empty) with the thresholds alert and no emit', async () => {
    const { fixture, el } = await render();
    setValue(fixture, el, 'input[name="name"]', 'Total monthly');
    setValue(fixture, el, 'input[name="limitUsd"]', '100');
    for (const bad of ['abc', '50, 50', '101', '']) {
      setValue(fixture, el, 'input[name="thresholds"]', bad);
      await submit(fixture, el);
      expect(el.querySelector('[role="alert"]')?.textContent).toContain(
        'Enter thresholds as whole percentages',
      );
      expect(fixture.componentInstance.submitted).toEqual([]);
    }
  });

  it('edit prefills all fields from the budget', async () => {
    const { el } = await renderEdit(PROVIDER_BUDGET);
    expect(el.querySelector('h2')?.textContent).toContain('Edit budget');
    expect((el.querySelector('input[name="name"]') as HTMLInputElement).value).toBe(
      'OpenRouter weekly',
    );
    expect((el.querySelector('select[name="scope"]') as HTMLSelectElement).value).toBe('provider');
    expect((el.querySelector('select[name="scopeRef"]') as HTMLSelectElement).value).toBe(
      'openrouter',
    );
    expect((el.querySelector('select[name="period"]') as HTMLSelectElement).value).toBe('weekly');
    expect((el.querySelector('input[name="limitUsd"]') as HTMLInputElement).value).toBe('10');
    expect((el.querySelector('input[name="thresholds"]') as HTMLInputElement).value).toBe('50, 80');
    expect((el.querySelector('input[name="isActive"]') as HTMLInputElement).checked).toBe(false);
    expect(el.querySelector('button[type="submit"]')?.textContent).toContain('Save changes');
  });

  it('edit emits only changed fields', async () => {
    const { fixture, el } = await renderEdit(TOTAL_BUDGET);
    setValue(fixture, el, 'input[name="name"]', 'Renamed');
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([{ name: 'Renamed' }]);
  });

  it('edit emits changed limit, thresholds, period, and active state only', async () => {
    const { fixture, el } = await renderEdit(PROVIDER_BUDGET);
    setSelect(fixture, el, 'select[name="period"]', 'monthly');
    setValue(fixture, el, 'input[name="limitUsd"]', '12.5');
    setValue(fixture, el, 'input[name="thresholds"]', '75, 25');
    setActive(fixture, el, true);
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([
      {
        period: 'monthly',
        limitUsd: '12.5',
        thresholds: [25, 75],
        isActive: true,
      },
    ]);
  });

  it('edit treats identical µUSD limit and reordered thresholds as no change and cancels', async () => {
    const { fixture, el } = await renderEdit(PROVIDER_BUDGET);
    setValue(fixture, el, 'input[name="limitUsd"]', '10.00');
    setValue(fixture, el, 'input[name="thresholds"]', '80, 50');
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([]);
    expect(fixture.componentInstance.cancelledCount).toBe(1);
  });

  it('edit switching provider → total emits scope only without scopeRef', async () => {
    const { fixture, el } = await renderEdit(PROVIDER_BUDGET);
    setSelect(fixture, el, 'select[name="scope"]', 'total');
    expect(el.querySelector('select[name="scopeRef"]')).toBeNull();
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([{ scope: 'total' }]);
  });

  it('edit switching total → provider emits scope and scopeRef', async () => {
    const { fixture, el } = await renderEdit(TOTAL_BUDGET);
    setSelect(fixture, el, 'select[name="scope"]', 'provider');
    expect((el.querySelector('select[name="scopeRef"]') as HTMLSelectElement).value).toBe(
      'openrouter',
    );
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([
      { scope: 'provider', scopeRef: 'openrouter' },
    ]);
  });

  it('edit switching provider openrouter → openai emits scopeRef only', async () => {
    const { fixture, el } = await renderEdit(PROVIDER_BUDGET);
    setSelect(fixture, el, 'select[name="scopeRef"]', 'openai');
    await submit(fixture, el);
    expect(fixture.componentInstance.submitted).toEqual([{ scopeRef: 'openai' }]);
  });

  it('dialog Cancel, close button, and Escape/cancel emit cancelled', async () => {
    const { fixture, el } = await render();
    const cancel = [...el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Cancel',
    ) as HTMLButtonElement;
    cancel.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cancelledCount).toBe(1);

    (el.querySelector('button[aria-label="Close dialog"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cancelledCount).toBe(2);

    const dialog = el.querySelector('dialog') as HTMLDialogElement;
    dialog.dispatchEvent(new Event('cancel'));
    fixture.detectChanges();
    expect(fixture.componentInstance.cancelledCount).toBe(3);
  });

  it('renders the parent error input as role=alert and disables actions while saving', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.error.set('Could not save the budget');
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Could not save the budget');

    fixture.componentInstance.saving.set(true);
    fixture.detectChanges();
    expect((el.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    expect(
      (el.querySelector('button[aria-label="Close dialog"]') as HTMLButtonElement).disabled,
    ).toBe(true);
    const cancel = [...el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Cancel',
    ) as HTMLButtonElement;
    expect(cancel.disabled).toBe(true);
  });
});
