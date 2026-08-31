import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type CgButtonVariant = 'primary' | 'secondary' | 'ghost';

const VARIANT_CLASSES: Record<CgButtonVariant, string> = {
  primary: 'bg-accent text-bg hover:bg-accent-strong',
  secondary: 'bg-surface-2 text-ink border border-border hover:bg-surface-3',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
};

/**
 * cg-button — attribute component on a real <button> for a11y.
 * Usage: <button cg-button variant="primary">Open dashboard</button>
 * Defaults to type="button" (safe inside/next to links); pass type="submit"
 * when the button must submit a form.
 */
@Component({
  selector: 'button[cg-button]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-content />`,
  host: {
    '[class]': 'classes()',
    '[attr.type]': 'type()',
  },
})
export class CgButton {
  readonly variant = input<CgButtonVariant>('primary');
  readonly type = input<'button' | 'submit'>('button');

  protected readonly classes = computed(
    () =>
      `rounded-md px-4 py-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 ${VARIANT_CLASSES[this.variant()]}`,
  );
}
