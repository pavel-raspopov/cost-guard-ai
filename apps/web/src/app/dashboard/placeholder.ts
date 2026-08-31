import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CgEmptyState } from '../shared';

/** Placeholder for dashboard sections arriving in later phases (data.phase from the route). */
@Component({
  selector: 'cg-placeholder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CgEmptyState],
  template: `
    <cg-empty-state icon="🚧" [title]="'Wiring in ' + phase()" [message]="message()">
      <a routerLink="/dashboard" class="text-sm text-accent transition-colors hover:text-accent-strong">
        ← Back to overview
      </a>
    </cg-empty-state>
  `,
})
export class Placeholder {
  private readonly route = inject(ActivatedRoute);

  protected readonly phase = this.route.snapshot.data['phase'] ?? 'a later phase';

  protected message(): string {
    return `This section ships in ${this.phase} of the build plan. The shell, tokens and layout are already in place — data and forms arrive with the phase.`;
  }
}

