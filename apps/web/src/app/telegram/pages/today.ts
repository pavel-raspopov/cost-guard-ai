import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { pctOf } from '@costguard/shared';
import { CgBadge, CgCard, CgMoney, CgProgressBar } from '../../shared';
import { TODAY_MOCKS, type TodayMockData } from '../mocks';

/** Today — glanceable hero: spend today, month-vs-budget meter, recent usage. */
@Component({
  selector: 'cg-today',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CgBadge, CgCard, CgMoney, CgProgressBar],
  template: `
    <div class="space-y-4">
      <cg-card>
        <div class="flex items-center justify-between">
          <p class="text-xs font-medium uppercase tracking-widest text-ink-3">Today</p>
          <cg-badge
            class="num"
            [tone]="monthPct() >= 100 ? 'danger' : monthPct() >= 80 ? 'warn' : 'accent'"
          >
            {{ statusLabel() }}
          </cg-badge>
        </div>
        <p class="mt-2 flex items-baseline gap-2">
          <cg-money class="text-3xl font-semibold" [value]="data.todaySpend" />
          <span class="text-sm text-ink-3">spent so far</span>
        </p>
        <div class="mt-4">
          <cg-progress-bar
            [value]="data.month.spend"
            [max]="data.month.limit"
            label="Monthly budget usage"
          />
        </div>
        <p class="mt-2 text-xs text-ink-2">
          <cg-money class="num" [value]="data.month.spend" />
          of
          <cg-money class="num" [value]="data.month.limit" />
          this month
        </p>
      </cg-card>

      <cg-card>
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-ink">Recent usage</h2>
          <span class="text-xs text-ink-3">last 24 hours</span>
        </div>
        <ul class="mt-3 space-y-2 text-sm">
          @for (row of data.recent; track row.model) {
            <li class="flex items-center justify-between border-t border-border pt-2 first:border-t-0 first:pt-0">
              <span class="truncate text-ink">{{ row.model }}</span>
              <cg-money class="text-ink-2" [value]="row.cost" />
            </li>
          }
        </ul>
      </cg-card>
    </div>
  `,
})
export class TodayPage {
  protected readonly data: TodayMockData = TODAY_MOCKS;

  protected readonly monthPct = computed(() =>
    Math.round(pctOf(this.data.month.spend, this.data.month.limit)),
  );

  protected readonly statusLabel = computed(() => {
    const pct = this.monthPct();
    if (pct >= 100) return 'Over budget';
    if (pct >= 80) return `Crossing soon — ${pct}%`;
    return `On track — ${pct}%`;
  });
}
