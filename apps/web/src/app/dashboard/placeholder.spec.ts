import { Component } from '@angular/core';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { Placeholder } from './placeholder';

@Component({
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
class Host {}

describe('Placeholder', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'usage',
            component: Placeholder,
            data: { phase: 'Phase 2' },
          },
        ]),
      ],
    }).compileComponents();
  });

  // Regression: the template called phase() on a string — placeholders
  // rendered empty at runtime while every test stayed green (2026-08-31).
  it('renders the route phase in the title and the explanatory message', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/usage');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Wiring in Phase 2');
    expect(el.textContent).toContain('ships in Phase 2');
  });
});
