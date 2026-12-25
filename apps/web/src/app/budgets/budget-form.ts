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
  createBudgetSchema,
  updateBudgetSchema,
  usdToMicroUsd,
  type Budget,
  type BudgetPeriod,
  type BudgetScope,
  type CreateBudgetInput,
  type UpdateBudgetInput,
} from '@costguard/shared';
import { CgButton, CgDialog } from '../shared';
import { CATEGORY_OPTIONS } from '../subscriptions/subscription-format';
import {
  PERIOD_OPTIONS,
  PROVIDER_OPTIONS,
  SCOPE_OPTIONS,
  limitInputValue,
  parseThresholdsInput,
  thresholdsInputValue,
} from './budget-format';

const INPUT_CLASS =
  'mt-1 w-full rounded-md border border-border bg-surface-2 px-3 py-3 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

const FIELD_ERROR_MESSAGES: Record<string, string> = {
  name: 'Enter a name (1–80 characters).',
  scope: 'Choose a scope.',
  scopeRef: 'Choose a provider or category.',
  period: 'Choose a period.',
  limitUsd: 'Enter a limit greater than 0 with at most 6 decimals.',
  thresholds: 'Enter thresholds as whole percentages 1–100, e.g. 50, 80, 100.',
  isActive: 'Choose the active state.',
};

function validationMessage(issues: readonly { path: readonly PropertyKey[] }[]): string {
  const field = String(issues[0]?.path?.[0] ?? '');
  return FIELD_ERROR_MESSAGES[field] ?? 'Check the form fields.';
}

function sameThresholds(a: readonly number[], b: readonly number[]): boolean {
  const left = [...a].sort((x, y) => x - y);
  const right = [...b].sort((x, y) => x - y);
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** PATCH only changed fields; switching to total omits scopeRef (API clears it). */
export function changedBudgetFields(original: Budget, next: UpdateBudgetInput): UpdateBudgetInput {
  const patch: UpdateBudgetInput = {};
  if (next.name !== undefined && next.name !== original.name) patch.name = next.name;
  if (next.scope !== undefined && next.scope !== original.scope) patch.scope = next.scope;
  const nextScope = next.scope ?? original.scope;
  if (nextScope !== 'total') {
    const nextRef = next.scopeRef !== undefined ? next.scopeRef : original.scopeRef;
    if (nextRef !== original.scopeRef) patch.scopeRef = nextRef ?? null;
  }
  if (next.period !== undefined && next.period !== original.period) patch.period = next.period;
  if (next.limitUsd !== undefined && usdToMicroUsd(next.limitUsd) !== original.limitMicroUsd) {
    patch.limitUsd = next.limitUsd;
  }
  if (next.thresholds !== undefined && !sameThresholds(next.thresholds, original.thresholds)) {
    patch.thresholds = next.thresholds;
  }
  if (next.isActive !== undefined && next.isActive !== original.isActive) {
    patch.isActive = next.isActive;
  }
  return patch;
}

@Component({
  selector: 'cg-budget-form',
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
            (input)="name.set(inputValue($event))"
            placeholder="Total monthly"
          />
        </label>
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Scope</span>
          <select [class]="inputClass" name="scope" (change)="onScope($event)">
            @for (option of scopeOptions; track option.value) {
              <option [value]="option.value" [selected]="option.value === scope()">
                {{ option.label }}
              </option>
            }
          </select>
        </label>
        @if (scope() !== 'total') {
          <label class="block">
            <span class="text-xs font-medium uppercase tracking-widest text-ink-3">
              {{ scope() === 'provider' ? 'Provider' : 'Category' }}
            </span>
            <select [class]="inputClass" name="scopeRef" (change)="onScopeRef($event)">
              @for (option of refOptions(); track option.value) {
                <option [value]="option.value" [selected]="option.value === scopeRef()">
                  {{ option.label }}
                </option>
              }
            </select>
          </label>
        }
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Period</span>
          <select [class]="inputClass" name="period" (change)="onPeriod($event)">
            @for (option of periodOptions; track option.value) {
              <option [value]="option.value" [selected]="option.value === period()">
                {{ option.label }}
              </option>
            }
          </select>
        </label>
        <label class="block">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Limit (USD)</span>
          <input
            [class]="inputClass"
            type="text"
            inputmode="decimal"
            name="limitUsd"
            autocomplete="off"
            required
            [value]="limitUsd()"
            (input)="limitUsd.set(inputValue($event))"
            placeholder="100.00"
          />
        </label>
        <label class="block sm:col-span-2">
          <span class="text-xs font-medium uppercase tracking-widest text-ink-3">
            Alert thresholds (%)
          </span>
          <input
            [class]="inputClass"
            type="text"
            name="thresholds"
            autocomplete="off"
            required
            [value]="thresholds()"
            (input)="thresholds.set(inputValue($event))"
            placeholder="50, 80, 100"
            aria-describedby="budget-thresholds-hint"
          />
          <span id="budget-thresholds-hint" class="mt-1 block text-xs text-ink-3">
            Percent of limit where alerts fire — comma-separated whole numbers 1–100.
          </span>
        </label>
        <label class="flex items-center gap-2 text-sm text-ink-2 sm:col-span-2">
          <input
            type="checkbox"
            name="isActive"
            class="h-4 w-4 rounded-sm border border-border bg-surface-2 accent-accent"
            [checked]="isActive()"
            (change)="isActive.set(checkedValue($event))"
          />
          Active (budgets evaluate and alert only while active)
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
            {{ saving() ? 'Saving…' : editing() ? 'Save changes' : 'Create budget' }}
          </button>
        </div>
      </form>
    </cg-dialog>
  `,
})
export class BudgetFormDialog {
  readonly open = input(false);
  readonly budget = input<Budget | null>(null);
  readonly saving = input(false);
  readonly error = input<string | null>(null);
  readonly submitted = output<CreateBudgetInput | UpdateBudgetInput>();
  readonly cancelled = output<void>();

  protected readonly inputClass = INPUT_CLASS;
  protected readonly scopeOptions = SCOPE_OPTIONS;
  protected readonly periodOptions = PERIOD_OPTIONS;
  protected readonly name = signal('');
  protected readonly scope = signal<BudgetScope>('total');
  protected readonly scopeRef = signal<string | null>(null);
  protected readonly period = signal<BudgetPeriod>('monthly');
  protected readonly limitUsd = signal('');
  protected readonly thresholds = signal('50, 80, 100');
  protected readonly isActive = signal(true);
  private readonly localError = signal<string | null>(null);

  protected readonly editing = computed(() => this.budget() !== null);
  protected readonly dialogTitle = computed(() => (this.editing() ? 'Edit budget' : 'Add budget'));
  protected readonly displayError = computed(() => this.localError() ?? this.error());
  protected readonly refOptions = computed(() =>
    this.scope() === 'provider' ? PROVIDER_OPTIONS : CATEGORY_OPTIONS,
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.resetForm(this.budget());
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.localError.set(null);
    const parsedThresholds = parseThresholdsInput(this.thresholds());
    if (parsedThresholds === null) {
      this.localError.set(FIELD_ERROR_MESSAGES['thresholds']!);
      return;
    }
    const payload = {
      name: this.name(),
      scope: this.scope(),
      scopeRef: this.scope() === 'total' ? null : this.scopeRef(),
      period: this.period(),
      limitUsd: this.limitUsd().trim(),
      thresholds: parsedThresholds,
      isActive: this.isActive(),
    };
    const original = this.budget();
    if (original) {
      const parsed = updateBudgetSchema.safeParse(payload);
      if (!parsed.success) {
        this.localError.set(validationMessage(parsed.error.issues));
        return;
      }
      const patch = changedBudgetFields(original, parsed.data);
      if (Object.keys(patch).length === 0) {
        this.cancelled.emit();
        return;
      }
      this.submitted.emit(patch);
      return;
    }
    const parsed = createBudgetSchema.safeParse(payload);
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

  protected onScope(event: Event): void {
    const scope = (event.target as HTMLSelectElement).value as BudgetScope;
    this.scope.set(scope);
    this.scopeRef.set(
      scope === 'provider' ? 'openrouter' : scope === 'category' ? 'ai_tool' : null,
    );
  }

  protected onScopeRef(event: Event): void {
    this.scopeRef.set((event.target as HTMLSelectElement).value);
  }

  protected onPeriod(event: Event): void {
    this.period.set((event.target as HTMLSelectElement).value as BudgetPeriod);
  }

  protected inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checkedValue(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  private resetForm(budget: Budget | null): void {
    this.localError.set(null);
    if (!budget) {
      this.name.set('');
      this.scope.set('total');
      this.scopeRef.set(null);
      this.period.set('monthly');
      this.limitUsd.set('');
      this.thresholds.set('50, 80, 100');
      this.isActive.set(true);
      return;
    }
    this.name.set(budget.name);
    this.scope.set(budget.scope);
    this.scopeRef.set(budget.scope === 'total' ? null : budget.scopeRef);
    this.period.set(budget.period);
    this.limitUsd.set(limitInputValue(budget.limitMicroUsd));
    this.thresholds.set(thresholdsInputValue(budget.thresholds));
    this.isActive.set(budget.isActive);
  }
}
