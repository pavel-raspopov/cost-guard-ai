import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * cg-chart-line — hand-rolled SVG area/sparkline for µUSD series.
 * Pure presentational: pass raw integer µUSD points, it normalizes to the viewBox.
 */
@Component({
  selector: 'cg-chart-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.viewBox]="viewBox"
      preserveAspectRatio="none"
      class="block h-full w-full"
      role="img"
      [attr.aria-label]="label()"
    >
      <path [attr.d]="areaPath()" class="fill-accent-soft" />
      <path [attr.d]="linePath()" class="fill-none stroke-accent" stroke-width="1.5" vector-effect="non-scaling-stroke" />
    </svg>
  `,
  host: { class: 'block h-24 w-full' },
})
export class CgChartLine {
  /** Series values (any scale — normalized to the viewBox). */
  readonly points = input.required<readonly number[]>();
  readonly label = input('Spend trend');

  protected readonly viewBox = '0 0 100 40';

  private readonly coords = computed(() => {
    const pts = this.points();
    if (pts.length === 0) return [];
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min || 1;
    const step = pts.length > 1 ? 100 / (pts.length - 1) : 0;
    return pts.map((p, i) => ({
      x: i * step,
      y: 38 - ((p - min) / span) * 36, // 2px padding top/bottom inside the 40-high viewBox
    }));
  });

  protected readonly linePath = computed(() => {
    const c = this.coords();
    if (c.length === 0) return '';
    return c.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  });

  protected readonly areaPath = computed(() => {
    const c = this.coords();
    if (c.length === 0) return '';
    return `${this.linePath()} L100,40 L0,40 Z`;
  });
}
