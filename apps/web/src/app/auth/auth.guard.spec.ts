import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type RouterStateSnapshot, type UrlTree } from '@angular/router';
import type { AuthUser } from '@costguard/shared';
import { authGuard } from './auth.guard';
import { AuthService } from './auth.service';

const USER: AuthUser = {
  id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
  email: ['dev', 'example.com'].join('@'),
  currency: 'usd',
  timezone: 'UTC',
};

describe('authGuard', () => {
  const authMock = {
    user: (): AuthUser | null => null,
    me: vi.fn(),
  };

  beforeEach(async () => {
    authMock.user = () => null;
    authMock.me = vi.fn();
    await TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authMock }],
    }).compileComponents();
  });

  const run = (url = '/dashboard/usage') => {
    const state = { url } as RouterStateSnapshot;
    return TestBed.runInInjectionContext(() =>
      authGuard({} as never, state),
    ) as Promise<boolean | UrlTree>;
  };

  it('allows navigation when a session user is already loaded', async () => {
    authMock.user = () => USER;
    expect(await run()).toBe(true);
    expect(authMock.me).not.toHaveBeenCalled();
  });

  it('redirects to login with returnUrl when unauthenticated', async () => {
    authMock.me = vi.fn(async () => null);
    const result = await run('/dashboard/usage');
    const serialized = TestBed.inject(Router).serializeUrl(result as UrlTree);
    expect(serialized).toContain('/login');
    expect(serialized).toContain('returnUrl=%2Fdashboard%2Fusage');
  });

  it('redirects with an unavailable error marker when the session check fails', async () => {
    authMock.me = vi.fn(async () => {
      throw { status: 500 };
    });
    const result = await run('/dashboard');
    const serialized = TestBed.inject(Router).serializeUrl(result as UrlTree);
    expect(serialized).toContain('error=unavailable');
  });
});
