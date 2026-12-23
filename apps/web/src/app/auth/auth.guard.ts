import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/**
 * Functional route guard for /dashboard/**. Restores the session via /auth/me
 * once; redirects to /login?returnUrl=… when unauthenticated.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.user()) return true;

  try {
    const user = await auth.me();
    if (user) return true;
  } catch {
    return router.createUrlTree(['/login'], {
      queryParams: { returnUrl: state.url, error: 'unavailable' },
    });
  }

  return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};
