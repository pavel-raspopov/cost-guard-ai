import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import type {
  Budget,
  BudgetPeriod,
  BudgetStatus,
  CreateBudgetInput,
  UpdateBudgetInput,
} from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { AlertsService } from '../budgets/alerts.service';
import {
  PERIOD_LABELS,
  STATUS_LABELS,
  STATUS_TONES,
  formatAlertTime,
  formatPeriodRange,
  scopeLabel as formatScopeLabel,
  thresholdsInputValue,
} from '../budgets/budget-format';
import { BudgetFormDialog } from '../budgets/budget-form';
import { BudgetsService } from '../budgets/budgets.service';
import {
  CgBadge,
  CgButton,
  CgCard,
  CgDialog,
  CgEmptyState,
  CgMoney,
  CgProgressBar,
} from '../shared';
import { resolveTimeZone } from '../usage/usage-dates';

/** Budgets — spend limits by scope/period with status meters, create/edit dialog and alert history. */
@Component({
  selector: 'cg-budgets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CgBadge,
    CgButton,
    CgCard,
    CgDialog,
    CgEmptyState,
    CgMoney,
    CgProgressBar,
    BudgetFormDialog,
  ],
  template: `
    <div class="space-y-8">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-lg font-semibold text-ink">Budgets</h1>
          <p class="mt-1 text-sm text-ink-2">
            Spend limits by scope and period — alerts fire when thresholds are crossed.
          </p>
        </div>
        <button cg-button variant="primary" type="button" (click)="openAdd()">Add budget</button>
      </div>

      @if (error(); as err) {
        <div
          role="alert"
          class="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-danger"
        >
          <span>{{ err }}</span>
          <button cg-button variant="secondary" type="button" (click)="reload()">Retry</button>
        </div>
      }
      @if (notice(); as msg) {
        <p
          role="status"
          aria-live="polite"
          class="rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-accent-strong"
        >
          {{ msg }}
        </p>
      }

      @if (budgets.loading() && budgets.budgets().length === 0 && !error()) {
        <p role="status" class="text-sm text-ink-2">Loading budgets…</p>
      } @else if (budgets.budgets().length > 0 || !error()) {
        @if (budgets.budgets().length === 0) {
          <cg-card>
            <cg-empty-state
              icon="◎"
              title="No budgets yet"
              message="Set a limit for total spend, a provider, or a subscription category."
            >
              <button cg-button variant="primary" type="button" (click)="openAdd()">
                Add your first budget
              </button>
            </cg-empty-state>
          </cg-card>
        } @else {
          <div class="grid gap-5">
            @for (budget of budgets.budgets(); track budget.id) {
              <cg-card>
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0">
                    <h2 class="text-base font-semibold text-ink">{{ budget.name }}</h2>
                    <p class="mt-1 text-xs text-ink-3">
                      {{ scopeLabel(budget.scope, budget.scopeRef) }} ·
                      {{ periodLabel(budget.period) }}
                    </p>
                  </div>
                  <div class="flex shrink-0 gap-2">
                    @if (budget.isActive) {
                      @if (statusFor(budget); as st) {
                        <cg-badge [tone]="statusTone(st.status)">{{
                          statusLabel(st.status)
                        }}</cg-badge>
                      }
                    } @else {
                      <cg-badge tone="neutral">Inactive</cg-badge>
                    }
                  </div>
                </div>

                @if (statusFor(budget); as st) {
                  <div class="mt-4 flex flex-wrap items-baseline justify-between gap-2">
                    <p class="flex flex-wrap items-baseline gap-1 text-sm text-ink-2">
                      <cg-money class="text-ink" [value]="st.spentMicroUsd" />
                      <span>of</span>
                      <cg-money [value]="budget.limitMicroUsd" />
                      <span>/ {{ budget.period === 'monthly' ? 'mo' : 'wk' }}</span>
                    </p>
                    <p class="num text-sm font-medium text-ink">{{ st.pctUsed }}%</p>
                  </div>
                  <div class="mt-2">
                    <cg-progress-bar
                      [value]="st.spentMicroUsd"
                      [max]="budget.limitMicroUsd"
                      [label]="budget.name + ' budget usage'"
                    />
                  </div>
                  <p class="mt-2 flex flex-wrap items-baseline gap-1 text-xs text-ink-3">
                    @if (st.remainingMicroUsd >= 0) {
                      <span><cg-money [value]="st.remainingMicroUsd" /> remaining</span>
                    } @else {
                      <span class="text-danger"
                        ><cg-money [value]="-st.remainingMicroUsd" /> over</span
                      >
                    }
                    <span>·</span>
                    <span class="num"
                      >{{ formatPeriodRange(st.periodStart, st.periodEnd, tz()) }} ({{
                        st.periodKey
                      }})</span
                    >
                    <span>·</span>
                    <span>
                      @if (st.nextThresholdPct !== null) {
                        Next alert {{ st.nextThresholdPct }}%
                      } @else {
                        All thresholds crossed
                      }
                    </span>
                    <span>·</span>
                    <span>Thresholds {{ thresholdsText(budget.thresholds) }}</span>
                  </p>
                } @else {
                  <p class="mt-4 text-sm text-ink-3">
                    Status unavailable —
                    <button
                      type="button"
                      class="text-accent hover:text-accent-strong focus-visible:ring-2 focus-visible:ring-accent/60"
                      (click)="reload()"
                    >
                      Retry
                    </button>
                  </p>
                }

                <div class="mt-4 flex justify-end gap-1 border-t border-border pt-3">
                  <button
                    type="button"
                    class="rounded-md px-2 py-1 text-xs font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/60"
                    [attr.aria-label]="'Edit ' + budget.name"
                    (click)="openEdit(budget)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="rounded-md px-2 py-1 text-xs font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
                    [attr.aria-label]="
                      (budget.isActive ? 'Deactivate ' : 'Activate ') + budget.name
                    "
                    [disabled]="pendingToggleId() === budget.id"
                    (click)="toggleActive(budget)"
                  >
                    {{ budget.isActive ? 'Deactivate' : 'Activate' }}
                  </button>
                  <button
                    type="button"
                    class="rounded-md px-2 py-1 text-xs font-medium text-danger transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent/60"
                    [attr.aria-label]="'Delete ' + budget.name"
                    (click)="askDelete(budget)"
                  >
                    Delete
                  </button>
                </div>
              </cg-card>
            }
          </div>
        }
      }

      <cg-card>
        <h2 class="text-sm font-semibold text-ink">Alert history</h2>
        @if (alertsError(); as aerr) {
          <div
            role="alert"
            class="mt-3 flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-danger"
          >
            <span>{{ aerr }}</span>
            <button cg-button variant="secondary" type="button" (click)="loadAlerts()">
              Retry
            </button>
          </div>
        } @else if (alerts.loading() && alerts.alerts().length === 0) {
          <p role="status" class="mt-3 text-sm text-ink-2">Loading alert history…</p>
        } @else if (alerts.alerts().length === 0) {
          <cg-empty-state
            icon="🔔"
            title="No alerts yet"
            message="Telegram alerts appear here when a budget crosses a threshold."
          />
        } @else {
          <div class="mt-4 overflow-x-auto">
            <table class="w-full min-w-[560px] text-sm">
              <thead>
                <tr class="text-left text-xs font-medium uppercase tracking-widest text-ink-3">
                  <th class="pb-2 pr-3 font-medium">When</th>
                  <th class="pb-2 pr-3 font-medium">Budget</th>
                  <th class="pb-2 pr-3 text-right font-medium">Threshold</th>
                  <th class="pb-2 pr-3 font-medium">Period</th>
                  <th class="pb-2 font-medium">Message</th>
                </tr>
              </thead>
              <tbody>
                @for (alert of alerts.alerts(); track alert.id) {
                  <tr class="border-t border-border align-top">
                    <td class="py-2 pr-3">
                      <time class="num text-ink-2" [attr.datetime]="alert.deliveredAt">
                        {{ formatAlertTime(alert.deliveredAt, tz()) }}
                      </time>
                    </td>
                    <td class="py-2 pr-3 font-medium text-ink">{{ alert.budgetName }}</td>
                    <td class="py-2 pr-3 text-right">
                      <span class="num">{{ alert.thresholdPct }}%</span>
                    </td>
                    <td class="py-2 pr-3">
                      <span class="num">{{ alert.periodKey }}</span>
                    </td>
                    <td class="py-2 text-ink-2">{{ alert.message }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </cg-card>

      <cg-budget-form
        [open]="formOpen()"
        [budget]="editing()"
        [saving]="formSaving()"
        [error]="formError()"
        (submitted)="save($event)"
        (cancelled)="closeForm()"
      />

      <cg-dialog
        [open]="deleteTarget() !== null"
        title="Delete budget"
        [dismissible]="!deleteBusy()"
        (closed)="cancelDelete()"
      >
        @if (deleteTarget(); as target) {
          <p class="text-sm text-ink-2">
            Delete <span class="font-medium text-ink">{{ target.name }}</span>? This removes the
            budget and its alert history.
          </p>
          <div class="mt-5 flex justify-end gap-2">
            <button
              cg-button
              variant="secondary"
              type="button"
              [disabled]="deleteBusy()"
              (click)="cancelDelete()"
            >
              Cancel
            </button>
            <button
              cg-button
              variant="primary"
              type="button"
              [disabled]="deleteBusy()"
              (click)="confirmDelete()"
            >
              {{ deleteBusy() ? 'Deleting…' : 'Delete budget' }}
            </button>
          </div>
        }
      </cg-dialog>
    </div>
  `,
})
export class BudgetsPage implements OnInit {
  protected readonly budgets = inject(BudgetsService);
  protected readonly alerts = inject(AlertsService);
  private readonly auth = inject(AuthService);

  protected readonly error = signal<string | null>(null);
  protected readonly alertsError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Budget | null>(null);
  protected readonly formSaving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly deleteTarget = signal<Budget | null>(null);
  protected readonly deleteBusy = signal(false);
  protected readonly pendingToggleId = signal<string | null>(null);

  protected readonly tz = computed(() => resolveTimeZone(this.auth.user()?.timezone));
  private readonly statusById = computed(
    () => new Map(this.budgets.statuses().map((status) => [status.budget.id, status])),
  );

  protected readonly scopeLabel = formatScopeLabel;
  protected readonly statusLabel = (status: BudgetStatus['status']): string =>
    STATUS_LABELS[status];
  protected readonly statusTone = (status: BudgetStatus['status']) => STATUS_TONES[status];
  protected readonly periodLabel = (period: BudgetPeriod): string => PERIOD_LABELS[period];
  protected readonly thresholdsText = (thresholds: readonly number[]): string =>
    thresholdsInputValue(thresholds);
  protected readonly formatPeriodRange = formatPeriodRange;
  protected readonly formatAlertTime = formatAlertTime;

  ngOnInit(): void {
    void this.reload();
  }

  protected statusFor(budget: Budget): BudgetStatus | null {
    return this.statusById().get(budget.id) ?? null;
  }

  protected async reload(): Promise<void> {
    this.error.set(null);
    this.alertsError.set(null);
    await Promise.all([this.loadBudgets(), this.loadAlerts()]);
  }

  protected async loadAlerts(): Promise<void> {
    this.alertsError.set(null);
    try {
      await this.alerts.load();
    } catch (err) {
      this.alertsError.set(this.message(err, 'Could not load alert history. Try again.'));
    }
  }

  protected openAdd(): void {
    this.formError.set(null);
    this.editing.set(null);
    this.formOpen.set(true);
  }

  protected openEdit(budget: Budget): void {
    this.formError.set(null);
    this.editing.set(budget);
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.editing.set(null);
    this.formError.set(null);
  }

  protected async save(input: CreateBudgetInput | UpdateBudgetInput): Promise<void> {
    this.formSaving.set(true);
    this.formError.set(null);
    const editing = this.editing();
    try {
      const saved = editing
        ? await this.budgets.update(editing.id, input as UpdateBudgetInput)
        : await this.budgets.create(input as CreateBudgetInput);
      this.notice.set(`Saved “${saved.name}”.`);
      this.formOpen.set(false);
      this.editing.set(null);
    } catch (err) {
      this.formError.set(this.message(err, 'Could not save the budget. Try again.'));
    } finally {
      this.formSaving.set(false);
    }
  }

  protected async toggleActive(budget: Budget): Promise<void> {
    this.error.set(null);
    this.notice.set(null);
    this.pendingToggleId.set(budget.id);
    try {
      const updated = await this.budgets.update(budget.id, { isActive: !budget.isActive });
      this.notice.set(
        updated.isActive ? `Reactivated “${updated.name}”.` : `Deactivated “${updated.name}”.`,
      );
    } catch (err) {
      this.error.set(this.message(err, 'Could not update the budget. Try again.'));
    } finally {
      this.pendingToggleId.set(null);
    }
  }

  protected askDelete(budget: Budget): void {
    this.error.set(null);
    this.notice.set(null);
    this.deleteTarget.set(budget);
  }

  protected cancelDelete(): void {
    this.deleteTarget.set(null);
  }

  protected async confirmDelete(): Promise<void> {
    const target = this.deleteTarget();
    if (!target) return;
    this.deleteBusy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await this.budgets.remove(target.id);
      this.alerts.dropBudget(target.id);
      this.deleteTarget.set(null);
      this.notice.set(`Deleted “${target.name}”.`);
      void this.refreshAlertsQuietly();
    } catch (err) {
      this.deleteTarget.set(null);
      this.error.set(this.message(err, 'Could not delete the budget. Try again.'));
    } finally {
      this.deleteBusy.set(false);
    }
  }

  private async loadBudgets(): Promise<void> {
    this.error.set(null);
    try {
      await this.budgets.load();
    } catch (err) {
      this.error.set(this.message(err, 'Could not load budgets. Try again.'));
    }
  }

  private async refreshAlertsQuietly(): Promise<void> {
    try {
      await this.alerts.load();
    } catch {
      // Alert rows refresh on the next reload; deletion already succeeded.
    }
  }

  private message(err: unknown, fallback: string): string {
    const apiMessage = (err as { error?: { message?: unknown } } | null)?.error?.message;
    const fromApi =
      typeof apiMessage === 'string'
        ? apiMessage
        : Array.isArray(apiMessage)
          ? apiMessage.join(', ')
          : null;
    const fromError = err instanceof Error && err.message ? err.message : null;
    return fromApi ?? fromError ?? fallback;
  }
}
