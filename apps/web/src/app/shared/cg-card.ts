import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * cg-card — the default surface panel: hairline border, card shadow, 20px padding.
 */
@Component({
  selector: 'cg-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="rounded-lg border border-border bg-surface p-5 shadow-card">
    <ng-content />
  </div>`,
})
export class CgCard {}
