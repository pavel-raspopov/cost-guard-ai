import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** cg-empty-state — icon + title + copy, with an optional CTA projected below. */
@Component({
  selector: 'cg-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="flex flex-col items-center gap-3 py-12 text-center">
    <div class="text-3xl" aria-hidden="true">{{ icon() }}</div>
    <p class="text-base font-semibold text-ink">{{ title() }}</p>
    <p class="max-w-sm text-sm text-ink-2">{{ message() }}</p>
    <div class="mt-2"><ng-content /></div>
  </div>`,
})
export class CgEmptyState {
  readonly icon = input('◻');
  readonly title = input.required<string>();
  readonly message = input.required<string>();
}
