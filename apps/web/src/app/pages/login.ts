import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { loginSchema } from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { CgButton } from '../shared';

/**
 * Login page. Mock-first: verified against a mocked AuthService before the
 * HTTP wiring landed; now calls the real service (see 2026-08-31 plan).
 */
@Component({
  selector: 'cg-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CgButton],
  template: `
    <div class="grid min-h-svh place-items-center p-6">
      <div class="w-full max-w-md">
        <a routerLink="/" class="mb-6 inline-block text-sm text-ink-2 transition-colors hover:text-ink">
          ← CostGuard AI
        </a>
        <div class="rounded-lg border border-border bg-surface p-8 shadow-card">
          <h1 class="text-lg font-semibold text-ink">Sign in</h1>
          <p class="mt-1 text-sm text-ink-2">Your session lives in a secure httpOnly cookie.</p>

          @if (error(); as err) {
            <p role="alert" class="mt-4 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-danger">
              {{ err }}
            </p>
          }

          <form class="mt-6 space-y-4" (submit)="submit($event)" novalidate>
            <label class="block">
              <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Email</span>
              <input
                class="mt-1 w-full rounded-md border border-border bg-surface-2 px-3 py-3 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                type="email"
                name="email"
                autocomplete="email"
                required
                [value]="email()"
                (input)="email.set(input($event))"
                placeholder="[EMAIL]"
              />
            </label>
            <label class="block">
              <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Password</span>
              <input
                class="mt-1 w-full rounded-md border border-border bg-surface-2 px-3 py-3 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                type="password"
                name="password"
                autocomplete="current-password"
                required
                [value]="password()"
                (input)="password.set(input($event))"
                placeholder="••••••••"
              />
            </label>
            <button cg-button variant="primary" type="submit" class="w-full" [disabled]="busy()">
              {{ busy() ? 'Signing in…' : 'Sign in' }}
            </button>
          </form>

          <p class="mt-6 text-xs text-ink-3">
            No account yet? Register via the API or ask the admin — this instance is single-user.
          </p>
        </div>
      </div>
    </div>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly email = signal('');
  readonly password = signal('');
  readonly error = signal<string | null>(
    this.route.snapshot.queryParamMap.get('error') === 'unavailable'
      ? 'Could not verify your session. Check your connection and sign in again.'
      : null,
  );
  readonly busy = signal(false);

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(null);

    const parsed = loginSchema.safeParse({ email: this.email(), password: this.password() });
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0]?.message ?? 'Check your credentials.');
      return;
    }

    this.busy.set(true);
    try {
      await this.auth.login(parsed.data.email, parsed.data.password);
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/dashboard';
      await this.router.navigateByUrl(returnUrl);
    } catch (err) {
      // Surface the API's message (HttpErrorResponse body on `.error`, e.g.
      // "Invalid email or password"), then Error.message, then generic copy.
      const apiMessage = (err as { error?: { message?: string } } | null)?.error?.message;
      const errorMessage = err instanceof Error && err.message ? err.message : null;
      this.error.set(apiMessage ?? errorMessage ?? 'Sign-in failed. Try again.');
    } finally {
      this.busy.set(false);
    }
  }

  protected input(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
