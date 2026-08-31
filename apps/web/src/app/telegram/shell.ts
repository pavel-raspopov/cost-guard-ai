import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TelegramService } from './telegram.service';

const NAV = [
  { path: '/telegram', label: 'Today', icon: '◔', exact: true },
  { path: '/telegram/budgets', label: 'Budgets', icon: '◎', exact: false },
  { path: '/telegram/settings', label: 'Settings', icon: '⚙', exact: false },
];

/**
 * Mini App shell: compact header, preview-mode banner outside Telegram,
 * bottom nav. Bootstraps the Telegram session once on construction.
 */
@Component({
  selector: 'cg-telegram-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="flex min-h-svh flex-col">
      <header class="flex items-center justify-between border-b border-border bg-surface px-4 py-3">
        <p class="text-sm font-semibold tracking-wide text-ink">
          CostGuard <span class="text-accent">AI</span>
        </p>
        @if (telegram.user(); as user) {
          <span class="truncate text-xs text-ink-3">
            {{ user.email ?? 'Telegram account' }}
          </span>
        }
      </header>

      @if (telegram.previewMode()) {
        <p role="status" class="border-b border-border bg-surface-2 px-4 py-2 text-xs text-warn">
          Preview mode — open inside Telegram for the live session.
        </p>
      }

      <main class="mx-auto w-full max-w-md flex-1 px-4 py-5">
        <router-outlet />
      </main>

      <nav class="sticky bottom-0 flex border-t border-border bg-surface" aria-label="Mini App">
        @for (item of nav; track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="text-accent"
            [routerLinkActiveOptions]="{ exact: item.exact }"
            class="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs text-ink-3 transition-colors hover:text-ink"
          >
            <span class="text-base" aria-hidden="true">{{ item.icon }}</span>
            <span>{{ item.label }}</span>
          </a>
        }
      </nav>
    </div>
  `,
})
export class TelegramShell {
  protected readonly telegram = inject(TelegramService);
  protected readonly nav = NAV;

  constructor() {
    void this.telegram.bootstrap();
  }
}
