import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { CgAlertTicker, type AlertTickerItem } from '../shared';

const NAV = [
  { path: '/dashboard', label: 'Overview', short: 'Overview', icon: '◱', exact: true },
  { path: '/dashboard/usage', label: 'Usage', short: 'Usage', icon: '≣', exact: false },
  {
    path: '/dashboard/subscriptions',
    label: 'Subscriptions',
    short: 'Subs',
    icon: '⧉',
    exact: false,
  },
  { path: '/dashboard/budgets', label: 'Budgets', short: 'Budgets', icon: '◎', exact: false },
  { path: '/dashboard/settings', label: 'Settings', short: 'Settings', icon: '⚙', exact: false },
];

/** Dashboard shell: sidebar nav + top bar (alert ticker, user, sign-out). */
@Component({
  selector: 'cg-dashboard-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, CgAlertTicker],
  template: `
    <div class="flex min-h-svh">
      <aside class="hidden w-56 shrink-0 flex-col border-r border-border bg-bg px-4 py-6 sm:flex">
        <a routerLink="/" class="px-2 text-sm font-semibold tracking-wide text-ink">
          CostGuard <span class="text-accent">AI</span>
        </a>
        <nav class="mt-8 flex flex-col gap-1" aria-label="Dashboard">
          @for (item of nav; track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="bg-surface-2 text-ink"
              [routerLinkActiveOptions]="{ exact: item.exact }"
              class="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <span class="text-base" aria-hidden="true">{{ item.icon }}</span>
              <span>{{ item.label }}</span>
            </a>
          }
        </nav>
        <p class="mt-auto px-3 text-xs text-ink-3">Phase 3 · live data</p>
      </aside>

      <div class="flex min-w-0 flex-1 flex-col">
        <header class="flex items-center gap-4 border-b border-border bg-surface px-5 py-3">
          <div class="min-w-0 flex-1">
            <cg-alert-ticker [items]="alerts" />
          </div>
          <span class="hidden truncate text-sm text-ink-2 md:block">{{ auth.user()?.email }}</span>
          <button
            type="button"
            class="rounded-md px-3 py-1.5 text-sm text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            (click)="auth.logout()"
          >
            Sign out
          </button>
        </header>

        <main class="mx-auto w-full max-w-[1200px] flex-1 px-5 pt-8 pb-24 sm:pb-8">
          <router-outlet />
        </main>

        <nav
          class="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface sm:hidden"
          aria-label="Dashboard mobile"
        >
          @for (item of nav; track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="text-accent"
              [routerLinkActiveOptions]="{ exact: item.exact }"
              [attr.aria-label]="item.label"
              class="flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-xs leading-tight text-ink-3 transition-colors hover:text-ink"
            >
              <span class="text-base" aria-hidden="true">{{ item.icon }}</span>
              <span class="w-full truncate text-center">{{ item.short }}</span>
            </a>
          }
        </nav>
      </div>
    </div>
  `,
})
export class DashboardLayout {
  protected readonly auth = inject(AuthService);
  protected readonly nav = NAV;
  protected readonly alerts: readonly AlertTickerItem[] = [];
}
