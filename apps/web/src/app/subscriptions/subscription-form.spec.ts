import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type {
  CreateSubscriptionInput,
  Subscription,
  UpdateSubscriptionInput,
} from '@costguard/shared';
import { SubscriptionFormDialog } from './subscription-form';

const SUB: Subscription = {
  id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
  name: 'Cursor Pro',
  vendor: 'Anysphere',
  category: 'ai_tool',
  priceMicroUsd: 20_000_000,
  monthlyMicroUsd: 20_000_000,
  currency: 'usd',
  billingCycle: 'monthly',
  nextRenewalAt: '2027-01-06T12:00:00.000Z',
  isActive: true,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

@Component({
  imports: [SubscriptionFormDialog],
  template: `
    <cg-subscription-form
      [open]="open()"
      [subscription]="subscription()"
      [saving]="saving()"
      [error]="error()"
      (submitted)="submitted.push($event)"
      (cancelled)="cancelledCount = cancelledCount + 1"
    />
  `,
})
class Host {
  readonly open = signal(true);
  readonly subscription = signal<Subscription | null>(null);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly submitted: (CreateSubscriptionInput | UpdateSubscriptionInput)[] = [];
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

describe('SubscriptionFormDialog', () => {
  const render = async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const setInput = (
    fixture: ReturnType<typeof TestBed.createComponent<Host>>,
    el: HTMLElement,
    selector: string,
    value: string,
  ) => {
    const input = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  };

  it('shows create defaults and rejects an empty name with a human-readable alert (no emit)', async () => {
    const { fixture, el } = await render();
    const submit = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.textContent).toContain('Create subscription');
    submit.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const alert = el.querySelector('[role="alert"]')?.textContent ?? '';
    expect(alert).toContain('Enter a name');
    expect(alert).not.toContain('Too small');
    expect(fixture.componentInstance.submitted).toEqual([]);
  });

  it('submits a valid create payload with trimmed/normalized fields via the real button', async () => {
    const { fixture, el } = await render();
    setInput(fixture, el, 'input[name="name"]', 'Cursor Pro');
    setInput(fixture, el, 'input[name="vendor"]', '  Anysphere  ');
    setInput(fixture, el, 'input[name="priceUsd"]', '20.00');
    setInput(fixture, el, 'select[name="category"]', 'ai_tool');
    setInput(fixture, el, 'select[name="billingCycle"]', 'monthly');
    const submit = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    submit.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.submitted).toEqual([
      {
        name: 'Cursor Pro',
        vendor: 'Anysphere',
        category: 'ai_tool',
        priceUsd: '20.00',
        currency: 'usd',
        billingCycle: 'monthly',
        nextRenewalAt: null,
        isActive: true,
      },
    ]);
  });

  it('prefills from an existing subscription in edit mode and emits only changed fields with null clears', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.subscription.set(SUB);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.textContent).toContain('Edit subscription');
    expect((el.querySelector('input[name="name"]') as HTMLInputElement).value).toBe('Cursor Pro');
    expect((el.querySelector('input[name="priceUsd"]') as HTMLInputElement).value).toBe('20');
    expect((el.querySelector('input[name="nextRenewalAt"]') as HTMLInputElement).value).toBe(
      '2027-01-06',
    );

    setInput(fixture, el, 'input[name="vendor"]', '');
    setInput(fixture, el, 'input[name="nextRenewalAt"]', '');
    setInput(fixture, el, 'input[name="priceUsd"]', '25.00');
    const submit = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.textContent).toContain('Save changes');
    submit.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.submitted).toEqual([
      {
        vendor: null,
        priceUsd: '25.00',
        nextRenewalAt: null,
      },
    ]);
  });

  it('sends only the changed field in edit mode and closes without emitting when nothing changed', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.subscription.set(SUB);
    fixture.detectChanges();
    await fixture.whenStable();
    const submit = el.querySelector('button[type="submit"]') as HTMLButtonElement;

    submit.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.submitted).toEqual([]);
    expect(fixture.componentInstance.cancelledCount).toBe(1);

    setInput(fixture, el, 'input[name="priceUsd"]', '25.00');
    submit.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.submitted).toEqual([{ priceUsd: '25.00' }]);
  });

  it('surfaces the parent API error input and disables the submit while saving', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.error.set('Could not save the subscription');
    fixture.componentInstance.saving.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not save the subscription',
    );
    expect((el.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('emits cancelled from the Cancel button and from the dialog close button', async () => {
    const { fixture, el } = await render();
    const cancel = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Cancel',
    ) as HTMLButtonElement;
    cancel.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cancelledCount).toBe(1);
    (el.querySelector('button[aria-label="Close dialog"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cancelledCount).toBe(2);
  });

  it('rejects a zero price with a friendly client-side alert and no emit', async () => {
    const { fixture, el } = await render();
    setInput(fixture, el, 'input[name="name"]', 'Zero Price');
    setInput(fixture, el, 'input[name="priceUsd"]', '0');
    (el.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    const alert = el.querySelector('[role="alert"]')?.textContent ?? '';
    expect(alert).toContain('Enter a price greater than 0');
    expect(fixture.componentInstance.submitted).toEqual([]);
  });
});
