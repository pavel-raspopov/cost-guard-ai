import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface CgChartBar {
  readonly value: number;
  /** Semantic tone per The Semantic-Only Rule: accent = normal, danger = over. */
  readonly tone?: 'accent' | 'danger';
}

/**
 * cg-chart-bars — daily grouped bars from µUSD values. Normalizes to the viewBox.
 */
@Component({
  selector: 'cg-chart-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.viewBox]="viewBox"
      preserveAspectRatio="none"
      class="block h-full w-full"
      role="img"
      [attr.aria-label]="label()"
    >
      @for (bar of rendered(); track $index) {
        <rect
          [attr.x]="bar.x"
          [attr.y]="bar.y"
          [attr.width]="bar.width"
          [attr.height]="bar.height"
          [attr.class]="bar.tone === 'danger' ? 'fill-danger' : 'fill-accent'"
          rx="1"
        />
      }
    </svg>
  `,
  host: { class: 'block h-28 w-full' },
})
export class CgChartBars {
  readonly bars = input.required<readonly CgChartBar[]>();
  readonly label = input('Daily spend');

  protected readonly viewBox = '0 0 100 40';
  private static readonly GAP = 0.6;

  protected readonly rendered = computed(() => {
    const data = this.bars();
    if (data.length === 0) return [];
    const max = Math.max(...data.map((b) => b.value)) || 1;
    const slot = 100 / data.length;
    const width = Math.max(0.5, slot - CgChartBars.GAP);
    return data.map((b, i) => {
      const height = (b.value / max) * 38; // 2px headroom
      return {
        x: +(i * slot + CgChartBars.GAP / 2).toFixed(2),
        y: +(40 - height).toFixed(2),
        width: +width.toFixed(2),
        height: +Math.max(0.5, height).toFixed(2),
        tone: b.tone,
      };
    });
  });
}
