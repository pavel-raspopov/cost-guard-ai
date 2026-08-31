import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { CgAlertTicker } from '../shared';
import { DASHBOARD_MOCKS } from './mocks';

const NAV = [
  { path: '/dashboard', label: 'Overview', icon: '◱', exact: true },
  { path: '/dashboard/usage', label: 'Usage', icon: '≣', exact: false },
  { path: '/dashboard/subscriptions', label: 'Subscriptions', icon: '⧉', exact: false },
  { path: '/dashboard/budgets', label: 'Budgets', icon: '◎', exact: false },
  { path: '/dashboard/settings', label: 'Settings', icon: '⚙', exact: false },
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
        <p class="mt-auto px-3 text-xs text-ink-3">Phase 1 · mock data</p>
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

        <main class="mx-auto w-full max-w-[1200px] flex-1 px-5 py-8">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class DashboardLayout {
  protected readonly auth = inject(AuthService);
  protected readonly nav = NAV;
  protected readonly alerts = DASHBOARD_MOCKS.alerts;
}
