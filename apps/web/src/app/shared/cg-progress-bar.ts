import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * cg-progress-bar — budget spend meter.
 * Fill color is semantic by percentage: accent → warn (≥80%) → danger (≥100%).
 */
@Component({
  selector: 'cg-progress-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div
    class="h-2 w-full overflow-hidden rounded-sm bg-surface-2"
    role="progressbar"
    [attr.aria-valuenow]="pct()"
    aria-valuemin="0"
    aria-valuemax="100"
    [attr.aria-label]="label()"
  >
    <div class="h-full rounded-sm transition-[width]" [class]="fillClasses()" [style.width.%]="pct()"></div>
  </div>`,
})
export class CgProgressBar {
  readonly value = input.required<number>();
  readonly max = input.required<number>();
  readonly label = input('Budget usage');

  /** Percent 0-100, capped. */
  readonly pct = computed(() => {
    const max = this.max();
    if (max <= 0) return 0;
    return Math.min(100, Math.round((this.value() / max) * 100));
  });

  protected readonly fillClasses = computed(() => {
    const raw = this.max() > 0 ? (this.value() / this.max()) * 100 : 0;
    if (raw >= 100) return 'bg-danger';
    if (raw >= 80) return 'bg-warn';
    return 'bg-accent';
  });
}
