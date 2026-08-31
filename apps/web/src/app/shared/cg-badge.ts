import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type CgBadgeTone = 'accent' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE_CLASSES: Record<CgBadgeTone, string> = {
  accent: 'bg-accent-soft text-accent-strong',
  warn: 'bg-surface-2 text-warn',
  danger: 'bg-surface-2 text-danger',
  info: 'bg-surface-2 text-info',
  neutral: 'bg-surface-2 text-ink-2',
};

/** cg-badge — small plan-less status tag (Synced, Over, Manual…). */
@Component({
  selector: 'cg-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span
    class="inline-flex items-center rounded-sm px-2 py-0.5 text-xs font-medium"
    [class]="toneClasses()"
    ><ng-content
  /></span>`,
})
export class CgBadge {
  readonly tone = input<CgBadgeTone>('neutral');

  protected readonly toneClasses = computed(() => TONE_CLASSES[this.tone()]);
}
