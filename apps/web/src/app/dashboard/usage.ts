import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { UsageAggregatesResponse, UsageEntry } from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { CgButton, CgCard, CgChartBars, CgEmptyState, CgMoney } from '../shared';
import {
  fillDailySeries,
  formatShortDateInTimeZone,
  presetRange,
  resolveTimeZone,
  type RangePreset,
} from '../usage/usage-dates';
import { UsageService } from '../usage/usage.service';

export const PAGE_SIZE = 50;

/** Usage — live ledger: range presets, summary stats, daily bars, breakdowns, paginated transactions. */
@Component({
  selector: 'cg-usage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CgButton, CgCard, CgChartBars, CgEmptyState, CgMoney],
  template: `
    <div class="space-y-8">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-lg font-semibold text-ink">Usage</h1>
          <p class="mt-1 text-sm text-ink-2">
            Every recorded spend, sliced by range, provider, and model.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          @for (option of presets; track option) {
            <button
              cg-button
              [variant]="preset() === option ? 'primary' : 'secondary'"
              type="button"
              [attr.aria-pressed]="preset() === option"
              (click)="selectPreset(option)"
            >
              {{ option }}
            </button>
          }
          <a
            [href]="exportHref()"
            download
            class="rounded-md border border-border bg-surface-2 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Export CSV
          </a>
        </div>
      </div>

      @if (error(); as err) {
        <div
          role="alert"
          class="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-danger"
        >
          <span>{{ err }}</span>
          <button cg-button variant="secondary" type="button" (click)="load()">Retry</button>
        </div>
      }

      @if (loading() && !aggregates()) {
        <p role="status" class="text-sm text-ink-2">Loading usage…</p>
      } @else if (aggregates(); as agg) {
        @if (agg.totals.transactions === 0) {
          <cg-card>
            <cg-empty-state
              icon="📊"
              title="No usage in this range"
              message="Connect an OpenRouter key in Settings or record manual usage — this ledger fills in from there."
            >
              <a
                routerLink="/dashboard/settings"
                class="text-sm text-accent transition-colors hover:text-accent-strong"
              >
                Go to Settings
              </a>
            </cg-empty-state>
          </cg-card>
        } @else {
          <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <cg-card>
              <p class="text-xs font-medium uppercase tracking-widest text-ink-3">Total spend</p>
              <p class="mt-2 text-2xl font-semibold">
                <cg-money [value]="agg.totals.costMicroUsd" />
              </p>
            </cg-card>
            <cg-card>
              <p class="text-xs font-medium uppercase tracking-widest text-ink-3">Transactions</p>
              <p class="num mt-2 text-2xl font-semibold text-ink">
                {{ agg.totals.transactions }}
              </p>
            </cg-card>
            <cg-card>
              <p class="text-xs font-medium uppercase tracking-widest text-ink-3">Prompt tokens</p>
              <p class="num mt-2 text-2xl font-semibold text-ink">{{ agg.totals.tokensPrompt }}</p>
            </cg-card>
            <cg-card>
              <p class="text-xs font-medium uppercase tracking-widest text-ink-3">
                Completion tokens
              </p>
              <p class="num mt-2 text-2xl font-semibold text-ink">
                {{ agg.totals.tokensCompletion }}
              </p>
            </cg-card>
          </div>

          <cg-card>
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-semibold text-ink">Daily spend</h2>
              <p class="num text-xs text-ink-3">{{ agg.range.from }} → {{ agg.range.to }}</p>
            </div>
            <div class="mt-4">
              <cg-chart-bars [bars]="dailyBars()" label="Daily spend" />
            </div>
          </cg-card>

          <div class="grid gap-5 lg:grid-cols-2">
            <cg-card class="min-w-0">
              <h2 class="text-sm font-semibold text-ink">By provider</h2>
              @if (agg.byProvider.length > 0) {
                <table class="mt-4 w-full text-sm">
                  <thead>
                    <tr class="text-left text-xs font-medium uppercase tracking-widest text-ink-3">
                      <th class="pb-2 font-medium">Provider</th>
                      <th class="pb-2 text-right font-medium">Cost</th>
                      <th class="pb-2 text-right font-medium" title="Transactions">Tx</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of agg.byProvider; track row.provider) {
                      <tr class="border-t border-border">
                        <td class="py-2 pr-2 text-ink">{{ row.provider }}</td>
                        <td class="py-2 text-right"><cg-money [value]="row.costMicroUsd" /></td>
                        <td class="num py-2 text-right text-ink-2">{{ row.transactions }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              } @else {
                <p class="mt-4 text-sm text-ink-2">No provider spend in this range.</p>
              }
            </cg-card>

            <cg-card class="min-w-0">
              <h2 class="text-sm font-semibold text-ink">By model</h2>
              @if (agg.byModel.length > 0) {
                <div class="mt-4 overflow-x-auto">
                  <table class="w-full min-w-[420px] text-sm">
                    <thead>
                      <tr
                        class="text-left text-xs font-medium uppercase tracking-widest text-ink-3"
                      >
                        <th class="pb-2 pr-3 font-medium">Model</th>
                        <th class="pb-2 pr-3 font-medium">Provider</th>
                        <th class="pb-2 pr-4 text-right font-medium">Cost</th>
                        <th class="pb-2 text-right font-medium">Transactions</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of agg.byModel; track row.provider + '|' + (row.model ?? '')) {
                        <tr class="border-t border-border">
                          <td class="break-words py-2 pr-3 text-ink">{{ modelLabel(row.model) }}</td>
                          <td class="py-2 pr-3 text-ink-2">{{ row.provider }}</td>
                          <td class="py-2 pr-4 text-right"><cg-money [value]="row.costMicroUsd" /></td>
                          <td class="num py-2 text-right text-ink-2">{{ row.transactions }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              } @else {
                <p class="mt-4 text-sm text-ink-2">No model spend in this range.</p>
              }
            </cg-card>
          </div>

          <cg-card>
            <h2 class="text-sm font-semibold text-ink">Transactions</h2>
            <div class="mt-4 overflow-x-auto">
              <table class="w-full text-sm">
                <thead>
                  <tr class="text-left text-xs font-medium uppercase tracking-widest text-ink-3">
                    <th class="pb-2 pr-3 font-medium">Date</th>
                    <th class="pb-2 pr-3 font-medium">Provider</th>
                    <th class="pb-2 pr-3 font-medium">Model</th>
                    <th class="pb-2 pr-3 font-medium">Source</th>
                    <th class="pb-2 pr-3 text-right font-medium">Tokens</th>
                    <th class="pb-2 pr-3 text-right font-medium">Cost</th>
                    <th class="pb-2 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody>
                  @for (tx of transactions(); track tx.id) {
                    <tr class="border-t border-border">
                      <td class="num whitespace-nowrap py-2 pr-3 text-ink-2">
                        <time [attr.datetime]="tx.occurredAt">{{ formatDate(tx.occurredAt) }}</time>
                      </td>
                      <td class="py-2 pr-3 text-ink">{{ tx.provider }}</td>
                      <td class="py-2 pr-3 text-ink">{{ modelLabel(tx.model) }}</td>
                      <td class="py-2 pr-3 text-ink-2">{{ tx.source }}</td>
                      <td class="num py-2 pr-3 text-right text-ink-2">
                        {{ tx.tokensPrompt + tx.tokensCompletion }}
                      </td>
                      <td class="py-2 pr-3 text-right">
                        <cg-money [value]="tx.costMicroUsd" />
                      </td>
                      <td class="py-2 text-ink-2">{{ tx.note ?? '—' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <div class="mt-4 flex items-center justify-between gap-3">
              <button
                cg-button
                variant="secondary"
                type="button"
                [disabled]="!hasPrev()"
                (click)="prevPage()"
              >
                Previous
              </button>
              <p class="num text-xs text-ink-3">{{ start() }}–{{ end() }} of {{ total() }}</p>
              <button
                cg-button
                variant="secondary"
                type="button"
                [disabled]="!hasNext()"
                (click)="nextPage()"
              >
                Next
              </button>
            </div>
          </cg-card>
        }
      }
    </div>
  `,
})
export class UsagePage implements OnInit {
  private readonly usage = inject(UsageService);
  private readonly auth = inject(AuthService);

  protected readonly presets: readonly RangePreset[] = ['7d', '30d', '90d'];

  protected readonly preset = signal<RangePreset>('30d');
  protected readonly offset = signal(0);
  protected readonly range = signal<{ from: string; to: string }>({ from: '', to: '' });
  protected readonly aggregates = signal<UsageAggregatesResponse | null>(null);
  protected readonly transactions = signal<UsageEntry[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly tz = computed(() => resolveTimeZone(this.auth.user()?.timezone));
  private requestSeq = 0;
  private committedPreset: RangePreset = '30d';
  private committedOffset = 0;

  protected readonly dailyBars = computed(() => {
    const agg = this.aggregates();
    if (!agg) return [];
    const range = this.range();
    return fillDailySeries(agg.byDay, range.from, range.to).map((value) => ({ value }));
  });
  protected readonly exportHref = computed(() => this.usage.exportUrl(this.range()));
  protected readonly start = computed(() => (this.total() === 0 ? 0 : this.offset() + 1));
  protected readonly end = computed(() => Math.min(this.offset() + PAGE_SIZE, this.total()));
  protected readonly hasPrev = computed(() => this.offset() > 0);
  protected readonly hasNext = computed(() => this.offset() + PAGE_SIZE < this.total());

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const seq = ++this.requestSeq;
    this.error.set(null);
    this.loading.set(true);
    const targetPreset = this.preset();
    const targetOffset = this.offset();
    const range = presetRange(targetPreset, this.tz());
    try {
      const [aggregates, list] = await Promise.all([
        this.usage.loadAggregates(range),
        this.usage.loadTransactions({ ...range, limit: PAGE_SIZE, offset: targetOffset }),
      ]);
      if (seq !== this.requestSeq) return;
      this.range.set(range);
      this.aggregates.set(aggregates);
      this.transactions.set(list.transactions);
      this.total.set(list.total);
      this.committedPreset = targetPreset;
      this.committedOffset = targetOffset;
    } catch (err) {
      if (seq !== this.requestSeq) return;
      this.preset.set(this.committedPreset);
      this.offset.set(this.committedOffset);
      this.error.set(this.message(err, 'Could not load usage. Try again.'));
    } finally {
      if (seq === this.requestSeq) this.loading.set(false);
    }
  }

  protected selectPreset(preset: RangePreset): void {
    if (this.preset() === preset) return;
    this.preset.set(preset);
    this.offset.set(0);
    void this.load();
  }

  protected prevPage(): void {
    if (!this.hasPrev()) return;
    this.offset.update((value) => Math.max(0, value - PAGE_SIZE));
    void this.load();
  }

  protected nextPage(): void {
    if (!this.hasNext()) return;
    this.offset.update((value) => value + PAGE_SIZE);
    void this.load();
  }

  protected modelLabel(model: string | null): string {
    return model ?? 'Unattributed';
  }

  protected formatDate(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return formatShortDateInTimeZone(date, this.tz());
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
