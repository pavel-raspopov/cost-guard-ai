import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import type {
  CreateSubscriptionInput,
  Subscription,
  UpdateSubscriptionInput,
} from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { CgBadge, CgButton, CgCard, CgDialog, CgEmptyState, CgMoney } from '../shared';
import { SubscriptionFormDialog } from '../subscriptions/subscription-form';
import {
  CATEGORY_LABELS,
  CYCLE_LABELS,
  formatRenewalDate,
  renewalRelative,
} from '../subscriptions/subscription-format';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { resolveTimeZone } from '../usage/usage-dates';

/** Subscriptions — recurring cost ledger with add/edit dialog and active-only monthly rollup. */
@Component({
  selector: 'cg-subscriptions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CgBadge, CgButton, CgCard, CgDialog, CgEmptyState, CgMoney, SubscriptionFormDialog],
  template: `
    <div class="space-y-8">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-lg font-semibold text-ink">Subscriptions</h1>
          <p class="mt-1 text-sm text-ink-2">
            Recurring tools and infrastructure — normalized to a monthly total.
          </p>
        </div>
        <button cg-button variant="primary" type="button" (click)="openAdd()">
          Add subscription
        </button>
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

      @if (subs.loading() && subs.rollup() === null) {
        <p role="status" class="text-sm text-ink-2">Loading subscriptions…</p>
      } @else if (subs.rollup() !== null || !error()) {
        <div class="grid gap-5 lg:grid-cols-5">
          <cg-card class="lg:col-span-2">
            <p class="text-xs font-medium uppercase tracking-widest text-ink-3">Monthly total</p>
            <p class="mt-2 flex items-baseline gap-2">
              <cg-money class="text-2xl font-semibold" [value]="rollupTotal()" />
              <span class="text-sm text-ink-3">/mo</span>
            </p>
            <p class="num mt-1 text-xs text-ink-3">{{ activeCount() }} active</p>
          </cg-card>

          <cg-card class="min-w-0 lg:col-span-3">
            <h2 class="text-sm font-semibold text-ink">By category</h2>
            @if (byCategory().length > 0) {
              <ul class="mt-3 divide-y divide-border">
                @for (row of byCategory(); track row.category) {
                  <li class="flex items-center justify-between gap-3 py-2 text-sm">
                    <span class="text-ink">
                      {{ categoryLabel(row.category) }}
                      <span class="num text-xs text-ink-3">{{ row.count }}×</span>
                    </span>
                    <cg-money class="text-ink-2" [value]="row.monthlyMicroUsd" />
                  </li>
                }
              </ul>
            } @else {
              <p class="mt-3 text-sm text-ink-2">No active subscriptions yet.</p>
            }
          </cg-card>
        </div>

        <cg-card>
          <h2 class="text-sm font-semibold text-ink">Subscriptions ledger</h2>
          @if (subs.subscriptions().length === 0) {
            <cg-empty-state
              icon="⧉"
              title="No subscriptions yet"
              message="Add recurring tools and infrastructure to track their monthly cost."
            >
              <button cg-button variant="primary" type="button" (click)="openAdd()">
                Add your first subscription
              </button>
            </cg-empty-state>
          } @else {
            <div class="mt-4 overflow-x-auto">
              <table class="w-full min-w-[720px] text-sm">
                <thead>
                  <tr class="text-left text-xs font-medium uppercase tracking-widest text-ink-3">
                    <th class="pb-2 pr-3 font-medium">Subscription</th>
                    <th class="pb-2 pr-3 font-medium">Category</th>
                    <th class="pb-2 pr-3 text-right font-medium">Price</th>
                    <th class="pb-2 pr-3 text-right font-medium">Monthly</th>
                    <th class="pb-2 pr-3 font-medium">Next renewal</th>
                    <th class="pb-2 pr-3 font-medium">Status</th>
                    <th class="pb-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (sub of subs.subscriptions(); track sub.id) {
                    <tr class="border-t border-border align-top">
                      <td class="py-2 pr-3">
                        <p class="font-medium text-ink">{{ sub.name }}</p>
                        @if (sub.vendor) {
                          <p class="text-xs text-ink-3">{{ sub.vendor }}</p>
                        }
                      </td>
                      <td class="py-2 pr-3 text-ink-2">{{ categoryLabel(sub.category) }}</td>
                      <td class="py-2 pr-3 text-right">
                        <cg-money [value]="sub.priceMicroUsd" />
                        <p class="text-xs text-ink-3">{{ cycleLabel(sub.billingCycle) }}</p>
                      </td>
                      <td class="py-2 pr-3 text-right">
                        <cg-money [value]="sub.monthlyMicroUsd" />
                      </td>
                      <td class="py-2 pr-3">
                        @if (sub.nextRenewalAt) {
                          <time class="num text-ink-2" [attr.datetime]="sub.nextRenewalAt">
                            {{ renewalDate(sub) }}
                          </time>
                          <p class="num text-xs text-ink-3">{{ renewalRelativeText(sub) }}</p>
                        } @else {
                          <span class="text-ink-3">—</span>
                        }
                      </td>
                      <td class="py-2 pr-3">
                        <cg-badge [tone]="sub.isActive ? 'accent' : 'neutral'">
                          {{ sub.isActive ? 'Active' : 'Inactive' }}
                        </cg-badge>
                      </td>
                      <td class="py-2 text-right">
                        <div class="flex justify-end gap-1">
                          <button
                            type="button"
                            class="rounded-md px-2 py-1 text-xs font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/60"
                            [attr.aria-label]="'Edit ' + sub.name"
                            (click)="openEdit(sub)"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            class="rounded-md px-2 py-1 text-xs font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
                            [attr.aria-label]="
                              (sub.isActive ? 'Deactivate ' : 'Activate ') + sub.name
                            "
                            [disabled]="pendingToggleId() === sub.id"
                            (click)="toggleActive(sub)"
                          >
                            {{ sub.isActive ? 'Deactivate' : 'Activate' }}
                          </button>
                          <button
                            type="button"
                            class="rounded-md px-2 py-1 text-xs font-medium text-danger transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent/60"
                            [attr.aria-label]="'Delete ' + sub.name"
                            (click)="askDelete(sub)"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </cg-card>
      }

      <cg-subscription-form
        [open]="formOpen()"
        [subscription]="editing()"
        [saving]="formSaving()"
        [error]="formError()"
        (submitted)="save($event)"
        (cancelled)="closeForm()"
      />

      <cg-dialog
        [open]="deleteTarget() !== null"
        title="Delete subscription"
        [dismissible]="!deleteBusy()"
        (closed)="cancelDelete()"
      >
        @if (deleteTarget(); as target) {
          <p class="text-sm text-ink-2">
            Delete <span class="font-medium text-ink">{{ target.name }}</span>? This removes it from
            the ledger and monthly rollup.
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
              {{ deleteBusy() ? 'Deleting…' : 'Delete subscription' }}
            </button>
          </div>
        }
      </cg-dialog>
    </div>
  `,
})
export class SubscriptionsPage implements OnInit {
  protected readonly subs = inject(SubscriptionsService);
  private readonly auth = inject(AuthService);

  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Subscription | null>(null);
  protected readonly formSaving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly deleteTarget = signal<Subscription | null>(null);
  protected readonly deleteBusy = signal(false);
  protected readonly pendingToggleId = signal<string | null>(null);

  private readonly tz = computed(() => resolveTimeZone(this.auth.user()?.timezone));
  protected readonly rollupTotal = computed(() => this.subs.rollup()?.monthlyTotalMicroUsd ?? 0);
  protected readonly activeCount = computed(() => this.subs.rollup()?.activeCount ?? 0);
  protected readonly byCategory = computed(() => this.subs.rollup()?.byCategory ?? []);

  ngOnInit(): void {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.error.set(null);
    try {
      await this.subs.load();
    } catch (err) {
      this.error.set(this.message(err, 'Could not load subscriptions. Try again.'));
    }
  }

  protected openAdd(): void {
    this.formError.set(null);
    this.editing.set(null);
    this.formOpen.set(true);
  }

  protected openEdit(sub: Subscription): void {
    this.formError.set(null);
    this.editing.set(sub);
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.editing.set(null);
    this.formError.set(null);
  }

  protected async save(input: CreateSubscriptionInput | UpdateSubscriptionInput): Promise<void> {
    this.formSaving.set(true);
    this.formError.set(null);
    const editing = this.editing();
    try {
      const saved = editing
        ? await this.subs.update(editing.id, input as UpdateSubscriptionInput)
        : await this.subs.create(input as CreateSubscriptionInput);
      this.notice.set(`Saved “${saved.name}”.`);
      this.formOpen.set(false);
      this.editing.set(null);
    } catch (err) {
      this.formError.set(this.message(err, 'Could not save the subscription. Try again.'));
    } finally {
      this.formSaving.set(false);
    }
  }

  protected async toggleActive(sub: Subscription): Promise<void> {
    this.error.set(null);
    this.notice.set(null);
    this.pendingToggleId.set(sub.id);
    try {
      const updated = await this.subs.update(sub.id, { isActive: !sub.isActive });
      this.notice.set(
        updated.isActive ? `Reactivated “${updated.name}”.` : `Deactivated “${updated.name}”.`,
      );
    } catch (err) {
      this.error.set(this.message(err, 'Could not update the subscription. Try again.'));
    } finally {
      this.pendingToggleId.set(null);
    }
  }

  protected askDelete(sub: Subscription): void {
    this.error.set(null);
    this.notice.set(null);
    this.deleteTarget.set(sub);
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
      await this.subs.remove(target.id);
      this.deleteTarget.set(null);
      this.notice.set(`Deleted “${target.name}”.`);
    } catch (err) {
      this.deleteTarget.set(null);
      this.error.set(this.message(err, 'Could not delete the subscription. Try again.'));
    } finally {
      this.deleteBusy.set(false);
    }
  }

  protected categoryLabel(category: Subscription['category']): string {
    return CATEGORY_LABELS[category];
  }

  protected cycleLabel(cycle: Subscription['billingCycle']): string {
    return CYCLE_LABELS[cycle];
  }

  protected renewalDate(sub: Subscription): string {
    return sub.nextRenewalAt ? formatRenewalDate(sub.nextRenewalAt, this.tz()) : '—';
  }

  protected renewalRelativeText(sub: Subscription): string {
    return sub.nextRenewalAt ? renewalRelative(sub.nextRenewalAt, this.tz()) : '';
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
