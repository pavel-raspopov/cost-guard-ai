import { TestBed } from '@angular/core/testing';
import { CgChartLine } from './cg-chart-line';

describe('CgChartLine', () => {
  const render = async (points: number[]) => {
    const fixture = TestBed.createComponent(CgChartLine);
    fixture.componentRef.setInput('points', points);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };

  it('draws line and area paths for a series', async () => {
    const el = await render([1_000_000, 2_000_000, 1_500_000]);
    const paths = el.querySelectorAll('path');
    expect(paths.length).toBe(2);
    const [area, line] = [paths[0], paths[1]];
    expect(area.getAttribute('d')).toMatch(/^M0\.00,/);
    expect(area.getAttribute('d')).toContain('L100,40');
    expect(area.getAttribute('d')).toContain('Z');
    expect(line.getAttribute('d')).toMatch(/^M0\.00,/);
    expect(line.getAttribute('d')).not.toContain('Z');
  });

  it('renders empty paths without points', async () => {
    const el = await render([]);
    const paths = el.querySelectorAll('path');
    expect(paths[0].getAttribute('d')).toBe('');
    expect(paths[1].getAttribute('d')).toBe('');
  });
});
