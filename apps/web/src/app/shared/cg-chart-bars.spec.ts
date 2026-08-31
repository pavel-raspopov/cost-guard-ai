import { TestBed } from '@angular/core/testing';
import { CgChartBar, CgChartBars } from './cg-chart-bars';

describe('CgChartBars', () => {
  const render = async (bars: CgChartBar[]) => {
    const fixture = TestBed.createComponent(CgChartBars);
    fixture.componentRef.setInput('bars', bars);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };

  it('renders one rect per bar, sized relative to the max', async () => {
    const el = await render([
      { value: 1_000_000 },
      { value: 2_000_000 },
      { value: 500_000, tone: 'danger' },
    ]);
    const rects = el.querySelectorAll('rect');
    expect(rects.length).toBe(3);
    const tallest = rects[1] as SVGRectElement;
    expect(tallest.getAttribute('class')).toContain('fill-accent');
    expect(Number(rects[2].getAttribute('height'))).toBeLessThan(Number(tallest.getAttribute('height')));
  });

  it('uses the danger tone when marked over', async () => {
    const el = await render([{ value: 10, tone: 'danger' }]);
    expect(el.querySelector('rect')!.getAttribute('class')).toContain('fill-danger');
  });

  it('renders nothing without data', async () => {
    const el = await render([]);
    expect(el.querySelectorAll('rect').length).toBe(0);
  });
});
