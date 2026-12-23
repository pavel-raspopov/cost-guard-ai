import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { CgButton } from '../shared';

const FEATURES = [
  {
    icon: '📘',
    title: 'One precise ledger',
    copy: 'Every AI token and dev-tool subscription in a single place, accounted in exact micro-dollars.',
  },
  {
    icon: '🛰',
    title: 'Automatic OpenRouter sync',
    copy: 'Usage snapshots sync on a schedule — idempotent, dedupe-safe, re-run friendly.',
  },
  {
    icon: '📣',
    title: 'Alerts before anger',
    copy: 'Budget thresholds at 50 / 80 / 100% ping your Telegram before spend spirals.',
  },
];

@Component({
  selector: 'cg-landing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CgButton],
  template: `
    <div class="min-h-svh">
      <header class="mx-auto flex max-w-6xl items-center justify-between px-5 py-6">
        <span class="text-sm font-semibold tracking-wide text-ink">CostGuard <span class="text-accent">AI</span></span>
        @if (sessionChecked()) {
          @if (user()) {
            <button
              type="button"
              class="text-sm text-ink-2 transition-colors hover:text-ink"
              (click)="signOut()"
            >
              Sign out
            </button>
          } @else {
            <a routerLink="/login" class="text-sm text-ink-2 transition-colors hover:text-ink">Sign in</a>
          }
        }
      </header>

      <main class="mx-auto max-w-6xl px-5">
        <section class="py-16 sm:py-24">
          <p class="text-xs font-medium uppercase tracking-widest text-accent">The precise ledger</p>
          <h1 class="mt-4 max-w-3xl font-semibold leading-tight" style="font-size: clamp(1.75rem, 3vw, 2.5rem)">
            Know exactly where your AI money goes — before it goes there.
          </h1>
          <p class="mt-4 max-w-xl text-sm text-ink-2 sm:text-base">
            CostGuard AI turns scattered AI-token and SaaS spending into one calm, exact ledger —
            with budgets, forecasts, and Telegram alerts that fire before budgets break.
          </p>
          <div class="mt-8 flex items-center gap-3">
            <a routerLink="/dashboard"><button cg-button variant="primary">Open dashboard</button></a>
            @if (sessionChecked() && !user()) {
              <a routerLink="/login"><button cg-button variant="ghost">Sign in</button></a>
            }
          </div>
        </section>

        <section class="grid gap-5 pb-24 sm:grid-cols-3">
          @for (feature of features; track feature.title) {
            <article class="rounded-lg border border-border bg-surface p-5 shadow-card">
              <div class="text-2xl" aria-hidden="true">{{ feature.icon }}</div>
              <h2 class="mt-3 text-base font-semibold text-ink">{{ feature.title }}</h2>
              <p class="mt-2 text-sm text-ink-2">{{ feature.copy }}</p>
            </article>
          }
        </section>

        <footer class="border-t border-border py-8 text-xs text-ink-3">
          CostGuard AI — a portfolio-grade personal tool. Self-hosted, no billing, honest numbers.
        </footer>
      </main>
    </div>
  `,
})
export class Landing implements OnInit {
  private readonly auth = inject(AuthService);
  protected readonly features = FEATURES;
  protected readonly user = this.auth.user;
  /** Auth controls wait for the session check so a signed-in reload never flashes "Sign in". */
  protected readonly sessionChecked = signal(false);

  ngOnInit(): void {
    if (this.auth.user()) {
      this.sessionChecked.set(true);
      return;
    }
    void this.auth
      .me()
      .catch(() => null)
      .finally(() => this.sessionChecked.set(true));
  }

  protected async signOut(): Promise<void> {
    await this.auth.logout();
  }
}
