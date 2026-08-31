import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CgBadgeTone } from './cg-badge';

export type AlertSeverity = 'ok' | 'info' | 'warn' | 'danger';

export interface AlertTickerItem {
  readonly severity: AlertSeverity;
  readonly message: string;
}

const SEVERITY_DOT: Record<AlertSeverity, string> = {
  ok: 'bg-ok',
  info: 'bg-info',
  warn: 'bg-warn',
  danger: 'bg-danger',
};

const SEVERITY_BADGE: Record<AlertSeverity, CgBadgeTone> = {
  ok: 'accent',
  info: 'info',
  warn: 'warn',
  danger: 'danger',
};

/** cg-alert-ticker — one-line severity ticker for the dashboard top bar. */
@Component({
  selector: 'cg-alert-ticker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (items().length === 0) {
      <span class="text-xs text-ink-3">No alerts</span>
    } @else {
      <ul class="flex min-w-0 items-center gap-6 overflow-hidden whitespace-nowrap">
        @for (alert of items(); track alert.message) {
          <li class="flex min-w-0 items-center gap-2">
            <span class="size-2 shrink-0 rounded-full" [class]="dotClass(alert.severity)" aria-hidden="true"></span>
            <span class="truncate text-xs text-ink-2">{{ alert.message }}</span>
            <span class="text-xs font-medium uppercase tracking-widest" [class]="badgeClass(alert.severity)">{{ alert.severity }}</span>
          </li>
        }
      </ul>
    }
  `,
})
export class CgAlertTicker {
  readonly items = input<readonly AlertTickerItem[]>([]);

  protected dotClass(severity: AlertSeverity): string {
    return SEVERITY_DOT[severity];
  }

  protected badgeClass(severity: AlertSeverity): string {
    return SEVERITY_BADGE[severity];
  }
}
