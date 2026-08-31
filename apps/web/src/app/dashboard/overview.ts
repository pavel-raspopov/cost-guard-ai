import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { pctOf } from '@costguard/shared';
import {
  CgCard,
  CgChartLine,
  CgMoney,
  CgProgressBar,
} from '../shared';
import { DashboardMockData, DASHBOARD_MOCKS } from './mocks';

/** Overview — month-vs-budget hero, 30d trend, top models, subscriptions. Mock data (Phase 1). */
@Component({
  selector: 'cg-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CgCard, CgChartLine, CgMoney, CgProgressBar],
  template: `
    <div class="space-y-8">
      <!-- Hero: month vs budget -->
      <cg-card>
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p class="text-xs font-medium uppercase tracking-widest text-ink-3">Month vs budget</p>
            <p class="mt-2 flex items-baseline gap-2">
              <cg-money class="text-2xl font-semibold" [value]="data.month.monthSpend" />
              <span class="text-sm text-ink-3">
                of <cg-money [value]="data.month.budgetLimit" />
              </span>
            </p>
          </div>
          <p class="text-sm" [class]="statusClass()">
            {{ statusLabel() }}
          </p>
        </div>
        <div class="mt-5">
          <cg-progress-bar
            [value]="data.month.monthSpend"
            [max]="data.month.budgetLimit"
            label="Monthly budget usage"
          />
        </div>
      </cg-card>

      <!-- 30-day trend -->
      <cg-card>
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-ink">Spend — last 30 days</h2>
          <cg-money class="text-sm text-ink-2" [value]="thirtyDayTotal()" />
        </div>
        <div class="mt-4 h-28">
          <cg-chart-line [points]="data.dailySpend" label="Daily spend, last 30 days" />
        </div>
      </cg-card>

      <div class="grid gap-5 lg:grid-cols-5">
        <!-- Top models -->
        <cg-card class="lg:col-span-3">
          <h2 class="text-sm font-semibold text-ink">Top models this month</h2>
          <table class="mt-4 w-full text-sm">
            <thead>
              <tr class="text-left text-xs font-medium uppercase tracking-widest text-ink-3">
                <th class="pb-2 font-medium">Model</th>
                <th class="pb-2 text-right font-medium">Cost</th>
                <th class="pb-2 text-right font-medium">Requests</th>
              </tr>
            </thead>
            <tbody>
              @for (row of data.topModels; track row.model) {
                <tr class="border-t border-border">
                  <td class="py-2 pr-2 text-ink">{{ row.model }}</td>
                  <td class="py-2 text-right"><cg-money [value]="row.cost" /></td>
                  <td class="num py-2 text-right text-ink-2">{{ row.requests }}</td>
                </tr>
              }
            </tbody>
          </table>
        </cg-card>

        <!-- Subscriptions mini-list -->
        <cg-card class="lg:col-span-2">
          <h2 class="text-sm font-semibold text-ink">Subscriptions</h2>
          <ul class="mt-4 space-y-2 text-sm">
            @for (sub of data.subscriptions; track sub.name) {
              <li class="flex items-center justify-between border-t border-border pt-2 first:border-t-0 first:pt-0">
                <span [class]="sub.active ? 'text-ink' : 'text-ink-3 line-through'">{{ sub.name }}</span>
                <cg-money class="text-ink-2" [value]="sub.monthlyCost" />
              </li>
            }
          </ul>
          <p class="mt-4 flex items-baseline justify-between border-t border-border pt-3 text-sm">
            <span class="text-ink-2">Monthly rollup</span>
            <cg-money [value]="subscriptionRollup()" />
          </p>
        </cg-card>
      </div>
    </div>
  `,
})
export class Overview {
  protected readonly data: DashboardMockData = DASHBOARD_MOCKS;

  protected readonly thirtyDayTotal = computed(() =>
    this.data.dailySpend.reduce((acc, v) => acc + v, 0),
  );

  protected readonly subscriptionRollup = computed(() =>
    this.data.subscriptions
      .filter((s) => s.active)
      .reduce((acc, s) => acc + s.monthlyCost, 0),
  );

  protected readonly monthPct = computed(() =>
    Math.round(pctOf(this.data.month.monthSpend, this.data.month.budgetLimit)),
  );

  protected readonly statusLabel = computed(() => {
    const pct = this.monthPct();
    if (pct >= 100) return 'Over budget';
    if (pct >= 80) return `Crossing soon — ${pct}% used`;
    return `On track — ${pct}% used`;
  });

  protected readonly statusClass = computed(() => {
    const pct = this.monthPct();
    if (pct >= 100) return 'text-danger';
    if (pct >= 80) return 'text-warn';
    return 'text-accent';
  });
}
