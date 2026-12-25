import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import {
  createSubscriptionSchema,
  updateSubscriptionSchema,
  usdToMicroUsd,
  type BillingCycle,
  type CreateSubscriptionInput,
  type Subscription,
  type SubscriptionCategory,
  type UpdateSubscriptionInput,
} from '@costguard/shared';
import { CgButton, CgDialog } from '../shared';
import {
  CATEGORY_OPTIONS,
  CYCLE_OPTIONS,
  priceInputValue,
  renewalInputValue,
} from './subscription-format';

const INPUT_CLASS =
  'mt-1 w-full rounded-md border border-border bg-surface-2 px-3 py-3 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

const FIELD_ERROR_MESSAGES: Record<string, string> = {
  name: 'Enter a name (1–80 characters).',
  vendor: 'Vendor must be 80 characters or fewer.',
  category: 'Choose a category.',
  priceUsd: 'Enter a price greater than 0 with at most 6 decimals.',
  currency: 'Currency must be USD.',
  billingCycle: 'Choose a billing cycle.',
  nextRenewalAt: 'Enter a valid renewal date.',
  isActive: 'Choose the active state.',
};

function validationMessage(issues: readonly { path: readonly PropertyKey[] }[]): string {
  const field = String(issues[0]?.path?.[0] ?? '');
  return FIELD_ERROR_MESSAGES[field] ?? 'Check the form fields.';
}

/** PATCH only what the user actually changed so stale dialog snapshots cannot overwrite newer edits. */
function changedFields(
  original: Subscription,
  next: UpdateSubscriptionInput,
): UpdateSubscriptionInput {
  const patch: UpdateSubscriptionInput = {};
  if (next.name !== undefined && next.name !== original.name) patch.name = next.name;
  if (next.vendor !== undefined && next.vendor !== original.vendor) patch.vendor = next.vendor;
  if (next.category !== undefined && next.category !== original.category) {
    patch.category = next.category;
  }
  if (next.priceUsd !== undefined && usdToMicroUsd(next.priceUsd) !== original.priceMicroUsd) {
    patch.priceUsd = next.priceUsd;
  }
  if (next.currency !== undefined && next.currency !== original.currency) {
    patch.currency = next.currency;
  }
  if (next.billingCycle !== undefined && next.billingCycle !== original.billingCycle) {
    patch.billingCycle = next.billingCycle;
  }
  if (next.nextRenewalAt !== undefined) {
    const originalDay = original.nextRenewalAt ? original.nextRenewalAt.slice(0, 10) : null;
    if (next.nextRenewalAt !== originalDay) patch.nextRenewalAt = next.nextRenewalAt;
  }
  if (next.isActive !== undefined && next.isActive !== original.isActive) {
    patch.isActive = next.isActive;
  }
  return patch;
}

/** Add/edit dialog for a subscription; validates with the shared schemas and emits the parsed payload. */
@Component({
  selector: 'cg-subscription-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CgButton, CgDialog],
  template: `
    <cg-dialog
      [open]="open()"
      [title]="dialogTitle()"
      [dismissible]="!saving()"
      (closed)="onDialogClosed()"
    >
      @if (displayError(); as err) {
        <p
          role="alert"
          class="mb-4 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-danger"
        >
          {{ err }}
        </p>
      }
      <form class="grid gap-4 sm:grid-cols-2" (submit)="submit($event)" novalidate>
        <label class="block sm:col-span-2">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Name</span>
          <input
            [class]="inputClass"
            type="text"
            name="name"
            autocomplete="off"
            maxlength="80"
            required
            [value]="name()"
            (input)="name.set(input($event))"
            placeholder="Cursor Pro"
          />
        </label>
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Vendor</span>
          <input
            [class]="inputClass"
            type="text"
            name="vendor"
            autocomplete="off"
            maxlength="80"
            [value]="vendor()"
            (input)="vendor.set(input($event))"
            placeholder="Optional"
          />
        </label>
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Category</span>
          <select [class]="inputClass" name="category" (change)="onCategory($event)">
            @for (option of categoryOptions; track option.value) {
              <option [value]="option.value" [selected]="option.value === category()">
                {{ option.label }}
              </option>
            }
          </select>
        </label>
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Price</span>
          <input
            [class]="inputClass"
            type="text"
            inputmode="decimal"
            name="priceUsd"
            autocomplete="off"
            required
            [value]="priceUsd()"
            (input)="priceUsd.set(input($event))"
            placeholder="20.00"
          />
        </label>
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Currency</span>
          <input
            [class]="inputClass"
            type="text"
            value="USD"
            disabled
            aria-label="Currency (USD only)"
          />
        </label>
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">
            Billing cycle
          </span>
          <select [class]="inputClass" name="billingCycle" (change)="onCycle($event)">
            @for (option of cycleOptions; track option.value) {
              <option [value]="option.value" [selected]="option.value === billingCycle()">
                {{ option.label }}
              </option>
            }
          </select>
        </label>
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">
            Next renewal
          </span>
          <input
            [class]="inputClass"
            type="date"
            name="nextRenewalAt"
            [value]="nextRenewalAt()"
            (input)="nextRenewalAt.set(input($event))"
          />
        </label>
        <label class="flex items-center gap-2 text-sm text-ink-2 sm:col-span-2">
          <input
            type="checkbox"
            name="isActive"
            class="h-4 w-4 rounded-sm border border-border bg-surface-2 accent-accent"
            [checked]="isActive()"
            (change)="isActive.set(checked($event))"
          />
          Active (counts toward the monthly rollup)
        </label>
        <div class="flex justify-end gap-2 sm:col-span-2">
          <button
            cg-button
            variant="secondary"
            type="button"
            [disabled]="saving()"
            (click)="onCancel()"
          >
            Cancel
          </button>
          <button cg-button variant="primary" type="submit" [disabled]="saving()">
            {{ saving() ? 'Saving…' : editing() ? 'Save changes' : 'Create subscription' }}
          </button>
        </div>
      </form>
    </cg-dialog>
  `,
})
export class SubscriptionFormDialog {
  readonly open = input(false);
  readonly subscription = input<Subscription | null>(null);
  readonly saving = input(false);
  readonly error = input<string | null>(null);
  readonly submitted = output<CreateSubscriptionInput | UpdateSubscriptionInput>();
  readonly cancelled = output<void>();

  protected readonly inputClass = INPUT_CLASS;
  protected readonly categoryOptions = CATEGORY_OPTIONS;
  protected readonly cycleOptions = CYCLE_OPTIONS;
  protected readonly name = signal('');
  protected readonly vendor = signal('');
  protected readonly category = signal<SubscriptionCategory>('ai_tool');
  protected readonly priceUsd = signal('');
  protected readonly billingCycle = signal<BillingCycle>('monthly');
  protected readonly nextRenewalAt = signal('');
  protected readonly isActive = signal(true);
  private readonly localError = signal<string | null>(null);

  protected readonly editing = computed(() => this.subscription() !== null);
  protected readonly dialogTitle = computed(() =>
    this.editing() ? 'Edit subscription' : 'Add subscription',
  );
  protected readonly displayError = computed(() => this.localError() ?? this.error());

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.resetForm(this.subscription());
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.localError.set(null);
    const payload = {
      name: this.name(),
      vendor: this.vendor().trim().length > 0 ? this.vendor() : null,
      category: this.category(),
      priceUsd: this.priceUsd().trim(),
      currency: 'usd' as const,
      billingCycle: this.billingCycle(),
      nextRenewalAt: this.nextRenewalAt().trim().length > 0 ? this.nextRenewalAt().trim() : null,
      isActive: this.isActive(),
    };
    const original = this.subscription();
    if (original) {
      const parsed = updateSubscriptionSchema.safeParse(payload);
      if (!parsed.success) {
        this.localError.set(validationMessage(parsed.error.issues));
        return;
      }
      const patch = changedFields(original, parsed.data);
      if (Object.keys(patch).length === 0) {
        // Nothing changed — close the dialog without an empty PATCH.
        this.cancelled.emit();
        return;
      }
      this.submitted.emit(patch);
      return;
    }
    const parsed = createSubscriptionSchema.safeParse(payload);
    if (!parsed.success) {
      this.localError.set(validationMessage(parsed.error.issues));
      return;
    }
    this.submitted.emit(parsed.data);
  }

  protected onCancel(): void {
    this.cancelled.emit();
  }

  protected onDialogClosed(): void {
    this.cancelled.emit();
  }

  protected onCategory(event: Event): void {
    this.category.set((event.target as HTMLSelectElement).value as SubscriptionCategory);
  }

  protected onCycle(event: Event): void {
    this.billingCycle.set((event.target as HTMLSelectElement).value as BillingCycle);
  }

  protected input(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  private resetForm(sub: Subscription | null): void {
    this.localError.set(null);
    if (!sub) {
      this.name.set('');
      this.vendor.set('');
      this.category.set('ai_tool');
      this.priceUsd.set('');
      this.billingCycle.set('monthly');
      this.nextRenewalAt.set('');
      this.isActive.set(true);
      return;
    }
    this.name.set(sub.name);
    this.vendor.set(sub.vendor ?? '');
    this.category.set(sub.category);
    this.priceUsd.set(priceInputValue(sub.priceMicroUsd));
    this.billingCycle.set(sub.billingCycle);
    this.nextRenewalAt.set(renewalInputValue(sub.nextRenewalAt));
    this.isActive.set(sub.isActive);
  }
}
