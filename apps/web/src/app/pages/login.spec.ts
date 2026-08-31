import { Component } from '@angular/core';
import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { LoginPage } from './login';
import { AuthService } from '../auth/auth.service';

// Constructed at runtime — see skill-observations #1 (privacy-redaction layer).
const testEmail = ['dev', 'example.com'].join('@');

@Component({ template: '' })
class DummyDashboard {}

describe('LoginPage', () => {
  // Holder object so individual tests can swap the login implementation.
  const authMock = { login: vi.fn(), logout: vi.fn() };

  beforeEach(async () => {
    authMock.login = vi.fn().mockResolvedValue({
      id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
      email: testEmail,
      currency: 'usd',
      timezone: 'UTC',
    });
    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([{ path: 'dashboard', component: DummyDashboard }]),
        { provide: AuthService, useValue: authMock },
      ],
    }).compileComponents();
  });

  const fillAndSubmit = async (email: string, password: string) => {
    const fixture = TestBed.createComponent(LoginPage);
    const el = fixture.nativeElement as HTMLElement;
    const inputs = el.querySelectorAll('input');
    const setVal = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    setVal(inputs[0] as HTMLInputElement, email);
    setVal(inputs[1] as HTMLInputElement, password);
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    return { el, fixture };
  };

  it('rejects an invalid email with a client-side zod error, no service call', async () => {
    const { el } = await fillAndSubmit('not-an-email', 'hunter22');
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('email');
    expect(authMock.login).not.toHaveBeenCalled();
  });

  it('submits via a real type="submit" button (regression: CgButton used to force type=button)', async () => {
    const fixture = TestBed.createComponent(LoginPage);
    const el = fixture.nativeElement as HTMLElement;
    const inputs = el.querySelectorAll('input');
    (inputs[0] as HTMLInputElement).value = testEmail;
    (inputs[0] as HTMLInputElement).dispatchEvent(new Event('input'));
    (inputs[1] as HTMLInputElement).value = 'hunter22';
    (inputs[1] as HTMLInputElement).dispatchEvent(new Event('input'));
    const button = el.querySelector('button[type="submit"]')!;
    expect(button.getAttribute('type')).toBe('submit');
    // Click the real button (not a synthetic submit) — jsdom wires click→submit
    // inside a form, so this exercises the same path as the browser.
    (button as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(authMock.login).toHaveBeenCalledWith(testEmail, 'hunter22');
  });

  it('calls the auth service with valid credentials', async () => {
    const { el } = await fillAndSubmit(testEmail, 'hunter22');
    expect(authMock.login).toHaveBeenCalledWith(testEmail, 'hunter22');
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('surfaces service errors as an alert', async () => {
    authMock.login = vi.fn().mockRejectedValue(new Error('Invalid email or password'));
    const { el } = await fillAndSubmit(testEmail, 'wrong');
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Invalid email or password');
  });

  it('surfaces the API error message from the HttpErrorResponse body shape', async () => {
    // Real HttpClient failures reject with HttpErrorResponse: body on `.error`,
    // and it is NOT an Error instance — the old code fell back to generic copy.
    authMock.login = vi.fn().mockRejectedValue({ error: { message: 'Invalid email or password' }, status: 401 });
    const { el } = await fillAndSubmit(testEmail, 'wrong');
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Invalid email or password');
  });
});

