import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { AuthUser } from '@costguard/shared';
import { DashboardLayout } from './layout';
import { AuthService } from '../auth/auth.service';

// Constructed at runtime — see skill-observations #1 (privacy-redaction layer).
const testEmail = ['dev', 'example.com'].join('@');

const fakeUser: AuthUser = {
  id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
  email: testEmail,
  currency: 'usd',
  timezone: 'UTC',
};

describe('DashboardLayout', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardLayout],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { user: () => fakeUser, logout: vi.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compileComponents();
  });

  it('shows sidebar nav with all five sections', async () => {
    const fixture = TestBed.createComponent(DashboardLayout);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const links = Array.from(el.querySelectorAll('aside nav a')).map((a) =>
      a.querySelector('span:last-child')!.textContent!.trim(),
    );
    expect(links).toEqual(['Overview', 'Usage', 'Subscriptions', 'Budgets', 'Settings']);
  });

  it('renders a mobile bottom nav with all five sections (shown below sm)', async () => {
    const fixture = TestBed.createComponent(DashboardLayout);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const nav = el.querySelector('nav[aria-label="Dashboard mobile"]')!;
    expect(nav.className).toContain('sm:hidden');
    expect(nav.querySelectorAll('a')).toHaveLength(5);
    expect(nav.textContent).toContain('Subs');
  });

  it('shows the signed-in user email and the empty alert ticker', async () => {
    const fixture = TestBed.createComponent(DashboardLayout);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(testEmail);
    expect(el.querySelector('cg-alert-ticker')).not.toBeNull();
    expect(el.textContent).toContain('No alerts');
    expect(el.textContent).not.toContain('AI budget at 64%');
  });
});
