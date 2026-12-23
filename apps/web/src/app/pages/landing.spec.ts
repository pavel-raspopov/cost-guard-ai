import { signal, type Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { AuthUser } from '@costguard/shared';
import { AuthService } from '../auth/auth.service';
import { Landing } from './landing';

const USER: AuthUser = {
  id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
  email: ['dev', 'example.com'].join('@'),
  currency: 'usd',
  timezone: 'UTC',
};

describe('Landing', () => {
  let userSignal: ReturnType<typeof signal<AuthUser | null>>;
  let authMock: {
    user: Signal<AuthUser | null>;
    me: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    userSignal = signal<AuthUser | null>(null);
    authMock = {
      user: userSignal.asReadonly(),
      me: vi.fn(async () => null),
      logout: vi.fn(async () => undefined),
    };
    TestBed.configureTestingModule({
      imports: [Landing],
      providers: [provideRouter([]), { provide: AuthService, useValue: authMock }],
    });
  });

  it('shows "Sign in" in the header and hero when signed out', async () => {
    const el = await render();
    expect(el.querySelector('header')!.textContent).toContain('Sign in');
    expect(el.querySelector('main')!.textContent).toContain('Open dashboard');
    expect(el.querySelector('main')!.textContent).toContain('Sign in');
    expect(el.querySelector('header')!.textContent).not.toContain('Sign out');
  });

  it('shows only "Sign out" in the header and only "Open dashboard" in the hero when signed in', async () => {
    authMock.me = vi.fn(async () => USER);
    userSignal.set(USER);
    const el = await render();
    const header = el.querySelector('header')!;
    const main = el.querySelector('main')!;
    expect(header.textContent).toContain('Sign out');
    expect(header.textContent).not.toContain('Sign in');
    expect(main.textContent).toContain('Open dashboard');
    expect(main.textContent).not.toContain('Sign in');
  });

  it('restores the session on load so a signed-in reload does not show "Sign in"', async () => {
    authMock.me = vi.fn(async () => {
      userSignal.set(USER);
      return USER;
    });
    const el = await render();
    expect(authMock.me).toHaveBeenCalledTimes(1);
    expect(el.querySelector('header')!.textContent).toContain('Sign out');
    expect(el.querySelector('main')!.textContent).not.toContain('Sign in');
  });

  it('calls logout when "Sign out" is clicked', async () => {
    userSignal.set(USER);
    const el = await render();
    const button = Array.from(el.querySelectorAll('header button')).find((b) =>
      b.textContent!.includes('Sign out'),
    ) as HTMLButtonElement;
    button.click();
    expect(authMock.logout).toHaveBeenCalledTimes(1);
  });
});
