import { TestBed } from '@angular/core/testing';
import { Overview } from './overview';

describe('Overview (mock data)', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Overview] }).compileComponents();
  });

  it('renders the month-vs-budget hero from mock data', async () => {
    const fixture = TestBed.createComponent(Overview);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Month vs budget');
    expect(el.textContent).toContain('$96.41');
    expect(el.textContent).toContain('of $150.00');
    expect(el.textContent).toContain('On track — 64% used');
  });

  it('renders the 30-day chart with an accessible label', async () => {
    const fixture = TestBed.createComponent(Overview);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('cg-chart-line svg[aria-label="Daily spend, last 30 days"]')).not.toBeNull();
  });

  it('lists top models and subscriptions with tabular money', async () => {
    const fixture = TestBed.createComponent(Overview);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('anthropic/claude-sonnet-4.5');
    expect(el.textContent).toContain('Cursor Pro');
    expect(el.textContent).toContain('Monthly rollup');
    expect(el.querySelectorAll('.num').length).toBeGreaterThan(5);
  });
});
