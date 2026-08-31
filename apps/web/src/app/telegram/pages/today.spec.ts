import { TestBed } from '@angular/core/testing';
import { formatUsd } from '@costguard/shared';
import { TODAY_MOCKS } from '../mocks';
import { TodayPage } from './today';

describe('TodayPage', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TodayPage] }).compileComponents();
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(TodayPage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the formatted spend for today (µUSD in, formatUsd out)', () => {
    const el = render();
    expect(el.textContent).toContain(formatUsd(TODAY_MOCKS.todaySpend));
  });

  it('renders the month-vs-budget meter with an on-track status (64%)', () => {
    const el = render();
    expect(el.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(el.textContent).toContain('On track — 64%');
  });

  it('lists the recent usage rows with formatted costs', () => {
    const el = render();
    for (const row of TODAY_MOCKS.recent) {
      expect(el.textContent).toContain(row.model);
      expect(el.textContent).toContain(formatUsd(row.cost));
    }
  });
});
