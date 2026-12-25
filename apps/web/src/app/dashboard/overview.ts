import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { BudgetStatus, UsageAggregatesResponse } from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { STATUS_LABELS, STATUS_TONES } from '../budgets/budget-format';
import { BudgetsService } from '../budgets/budgets.service';
import {
  CgBadge,
  CgButton,
  CgCard,
  CgChartLine,
  CgEmptyState,
  CgMoney,
  CgProgressBar,
} from '../shared';
import { CATEGORY_LABELS } from '../subscriptions/subscription-format';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { UsageService } from '../usage/usage.service';
import {
  currentMonthRange,
  fillDailySeries,
  rangeEndingToday,
  resolveTimeZone,
} from '../usage/usage-dates';

/** Overview — live month spend, 30-day trend, top models, live budget card, subscriptions rollup. */
@Component({
  selector: 'cg-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    CgBadge,
    CgButton,
    CgCard,
    CgChartLine,
    CgEmptyState,
    CgMoney,
    CgProgressBar,
  ],
  template: `
    <div class="space-y-8">
      @if (error(); as err) {
        <div
          role="alert"
          class="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-danger"
        >
          <span>{{ err }}</span>
          <button cg-button variant="secondary" type="button" (click)="load()">Retry</button>
        </div>
      }

      @if (loading() && !month() && !thirty()) {
        <p role="status" class="text-sm text-ink-2">Loading usage…</p>
      } @else if (month(); as m) {
        @if (thirty(); as t) {
          @if (!isEmpty()) {
            <cg-card>
              <div class="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p class="text-xs font-medium uppercase tracking-widest text-ink-3">This month</p>
                  <p class="mt-2 flex items-baseline gap-2">
                    <cg-money class="text-2xl font-semibold" [value]="monthTotal()" />
                    <span class="num text-sm text-ink-3">
                      {{ monthTransactions() }} transactions · {{ m.range.from }} → {{ m.range.to }}
                    </span>
                  </p>
                </div>
              </div>
            </cg-card>

            <cg-card>
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-semibold text-ink">Spend — last 30 days</h2>
                <cg-money class="text-sm text-ink-2" [value]="thirtyDayTotal()" />
              </div>
              @if (thirtyDayTotal() > 0) {
                <div class="mt-4 h-28">
                  <cg-chart-line [points]="dailyPoints()" label="Daily spend, last 30 days" />
                </div>
              } @else {
                <p class="mt-4 text-sm text-ink-2">No spend in the last 30 days.</p>
              }
            </cg-card>
          }

          <div class="grid gap-5 lg:grid-cols-5">
            @if (isEmpty()) {
              <cg-card class="lg:col-span-3">
                <cg-empty-state
                  icon="📊"
                  title="No usage yet"
                  message="Connect an OpenRouter key in Settings — the first sync starts your ledger."
                >
                  <a
                    routerLink="/dashboard/settings"
                    class="text-sm text-accent transition-colors hover:text-accent-strong"
                  >
                    Add a provider key
                  </a>
                </cg-empty-state>
              </cg-card>
            } @else {
              <cg-card class="min-w-0 lg:col-span-3">
                <h2 class="text-sm font-semibold text-ink">Top models this month</h2>
                @if (topModels().length > 0) {
                  <table class="mt-4 w-full text-sm">
                    <thead>
                      <tr
                        class="text-left text-xs font-medium uppercase tracking-widest text-ink-3"
                      >
                        <th class="pb-2 font-medium">Model</th>
                        <th class="pb-2 text-right font-medium">Cost</th>
                        <th class="pb-2 text-right font-medium" title="Transactions">Tx</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of topModels(); track row.provider + '|' + (row.model ?? '')) {
                        <tr class="border-t border-border">
                          <td class="break-words py-2 pr-2 text-ink">
                            {{ modelLabel(row.model) }}
                          </td>
                          <td class="py-2 text-right"><cg-money [value]="row.costMicroUsd" /></td>
                          <td class="num py-2 text-right text-ink-2">{{ row.transactions }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                } @else {
                  <p class="mt-4 text-sm text-ink-2">No model spend this month.</p>
                }
              </cg-card>
            }

            <div class="space-y-5 lg:col-span-2">
              <cg-card class="min-w-0">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="text-sm font-semibold text-ink">Budget</h2>
                  @if (primaryBudget(); as st) {
                    <cg-badge [tone]="statusTone(st.status)">{{ statusLabel(st.status) }}</cg-badge>
                  }
                </div>
                @if (budgetError(); as bErr) {
                  <div
                    role="alert"
                    class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-xs text-danger"
                  >
                    <span>{{ bErr }}</span>
                    <button cg-button variant="secondary" type="button" (click)="loadBudgets()">
                      Retry
                    </button>
                  </div>
                } @else if (primaryBudget(); as st) {
                  <p class="mt-3 text-sm font-medium text-ink">{{ st.budget.name }}</p>
                  <div class="mt-2">
                    <cg-progress-bar
                      [value]="st.spentMicroUsd"
                      [max]="st.budget.limitMicroUsd"
                      [label]="st.budget.name + ' budget usage'"
                    />
                  </div>
                  <p class="mt-2 flex flex-wrap items-baseline gap-1 text-xs text-ink-3">
                    <cg-money [value]="st.spentMicroUsd" />
                    <span>of</span>
                    <cg-money [value]="st.budget.limitMicroUsd" />
                    <span class="num">{{ st.pctUsed }}%</span>
                    @if (st.remainingMicroUsd >= 0) {
                      <span>· <cg-money [value]="st.remainingMicroUsd" /> remaining</span>
                    } @else {
                      <span>· <cg-money [value]="-st.remainingMicroUsd" /> over</span>
                    }
                  </p>
                  <a
                    routerLink="/dashboard/budgets"
                    class="mt-2 inline-block text-xs text-accent transition-colors hover:text-accent-strong"
                    >Manage</a
                  >
                } @else if (budgetStore.loading()) {
                  <p class="mt-3 text-sm text-ink-2">Loading budget…</p>
                } @else if (!hasBudgets()) {
                  <p class="mt-3 text-sm text-ink-2">
                    No budget yet —
                    <a
                      routerLink="/dashboard/budgets"
                      class="text-accent transition-colors hover:text-accent-strong"
                      >Set up a budget</a
                    >
                  </p>
                } @else {
                  <p class="mt-3 text-sm text-ink-2">
                    No active budget —
                    <a
                      routerLink="/dashboard/budgets"
                      class="text-accent transition-colors hover:text-accent-strong"
                      >Manage budgets</a
                    >
                  </p>
                }
              </cg-card>

              <cg-card class="min-w-0">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="text-sm font-semibold text-ink">Subscriptions</h2>
                  <a
                    routerLink="/dashboard/subscriptions"
                    class="text-xs text-accent transition-colors hover:text-accent-strong"
                  >
                    Manage
                  </a>
                </div>
                @if (subsError(); as subErr) {
                  <div
                    role="alert"
                    class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-xs text-danger"
                  >
                    <span>{{ subErr }}</span>
                    <button
                      cg-button
                      variant="secondary"
                      type="button"
                      (click)="loadSubscriptions()"
                    >
                      Retry
                    </button>
                  </div>
                } @else if (subsRollup(); as rollup) {
                  @if (rollup.activeCount === 0) {
                    <cg-empty-state
                      icon="⧉"
                      title="No active subscriptions"
                      message="Add recurring tools to track their monthly cost."
                    >
                      <a
                        routerLink="/dashboard/subscriptions"
                        class="text-sm text-accent transition-colors hover:text-accent-strong"
                      >
                        Add your first subscription
                      </a>
                    </cg-empty-state>
                  } @else {
                    <p class="mt-3 flex items-baseline gap-1">
                      <cg-money
                        class="text-2xl font-semibold"
                        [value]="rollup.monthlyTotalMicroUsd"
                      />
                      <span class="text-sm text-ink-3">/mo</span>
                    </p>
                    <p class="num mt-1 text-xs text-ink-3">{{ rollup.activeCount }} active</p>
                    <ul class="mt-3 divide-y divide-border border-t border-border">
                      @for (cat of rollup.byCategory; track cat.category) {
                        <li class="flex items-center justify-between gap-3 py-2 text-sm">
                          <span class="text-ink">
                            {{ categoryLabel(cat.category) }}
                            <span class="num text-xs text-ink-3">{{ cat.count }}×</span>
                          </span>
                          <cg-money class="text-ink-2" [value]="cat.monthlyMicroUsd" />
                        </li>
                      }
                    </ul>
                  }
                } @else {
                  <p class="mt-3 text-sm text-ink-2">No subscriptions yet.</p>
                }
              </cg-card>
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class Overview implements OnInit {
  private readonly usage = inject(UsageService);
  private readonly auth = inject(AuthService);
  private readonly subscriptions = inject(SubscriptionsService);
  protected readonly budgetStore = inject(BudgetsService);

  protected readonly month = signal<UsageAggregatesResponse | null>(null);
  protected readonly subsRollup = computed(() => this.subscriptions.rollup());
  protected readonly subsError = signal<string | null>(null);
  protected readonly budgetError = signal<string | null>(null);
  protected readonly primaryBudget = computed<BudgetStatus | null>(
    () => this.budgetStore.statuses().find((item) => item.budget.isActive) ?? null,
  );
  protected readonly hasBudgets = computed(() => this.budgetStore.budgets().length > 0);
  protected readonly thirty = signal<UsageAggregatesResponse | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly monthTotal = computed(() => this.month()?.totals.costMicroUsd ?? 0);
  protected readonly monthTransactions = computed(() => this.month()?.totals.transactions ?? 0);
  protected readonly thirtyDayTotal = computed(() => this.thirty()?.totals.costMicroUsd ?? 0);
  protected readonly dailyPoints = computed(() => {
    const agg = this.thirty();
    return agg ? fillDailySeries(agg.byDay, agg.range.from, agg.range.to) : [];
  });
  protected readonly topModels = computed(() => (this.month()?.byModel ?? []).slice(0, 5));
  protected readonly isEmpty = computed(
    () =>
      !this.loading() &&
      this.month() !== null &&
      this.thirty() !== null &&
      this.monthTotal() === 0 &&
      this.thirtyDayTotal() === 0,
  );

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set(null);
    this.subsError.set(null);
    this.loading.set(true);
    const tz = resolveTimeZone(this.auth.user()?.timezone);
    // Subscriptions and budgets load alongside usage but settle independently, so a
    // rollup failure cannot blank the usage cards (or vice versa).
    const subscriptionsLoad = this.loadSubscriptions();
    const budgetsLoad = this.loadBudgets();
    try {
      const [month, thirty] = await Promise.all([
        this.usage.loadAggregates(currentMonthRange(tz)),
        this.usage.loadAggregates(rangeEndingToday(30, tz)),
      ]);
      this.month.set(month);
      this.thirty.set(thirty);
    } catch (err) {
      this.error.set(this.message(err, 'Could not load usage. Try again.'));
    } finally {
      this.loading.set(false);
    }
    await Promise.all([subscriptionsLoad, budgetsLoad]);
  }

  protected async loadSubscriptions(): Promise<void> {
    this.subsError.set(null);
    try {
      await this.subscriptions.load();
    } catch (err) {
      this.subsError.set(this.message(err, 'Could not load subscriptions. Try again.'));
    }
  }

  protected async loadBudgets(): Promise<void> {
    this.budgetError.set(null);
    try {
      await this.budgetStore.load();
    } catch (err) {
      this.budgetError.set(this.message(err, 'Could not load budgets. Try again.'));
    }
  }

  protected statusLabel(status: BudgetStatus['status']): string {
    return STATUS_LABELS[status];
  }

  protected statusTone(status: BudgetStatus['status']): 'accent' | 'warn' | 'danger' {
    return STATUS_TONES[status];
  }

  protected categoryLabel(category: keyof typeof CATEGORY_LABELS): string {
    return CATEGORY_LABELS[category];
  }

  protected modelLabel(model: string | null): string {
    return model ?? 'Unattributed';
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
