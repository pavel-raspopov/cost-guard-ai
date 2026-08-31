import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatUsd } from '@costguard/shared';

/**
 * cg-money — renders integer µUSD through the shared formatter.
 * The ONLY sanctioned way to display money in templates.
 */
@Component({
  selector: 'cg-money',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="num">{{ text() }}</span>`,
})
export class CgMoney {
  /** Amount in integer micro-dollars (µUSD). */
  readonly value = input.required<number>();
  /** Compact k-suffix above $1,000 (e.g. $1.2k). */
  readonly compact = input(false);

  readonly text = computed(() => formatUsd(this.value(), { compact: this.compact() }));
}
