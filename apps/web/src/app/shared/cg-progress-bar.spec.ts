import { TestBed } from '@angular/core/testing';
import { CgProgressBar } from './cg-progress-bar';

describe('CgProgressBar', () => {
  const render = async (value: number, max: number) => {
    const fixture = TestBed.createComponent(CgProgressBar);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('max', max);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const track = el.querySelector('div')!;
    const fill = track.firstElementChild as HTMLElement;
    return { track, fill };
  };

  it('is accent under 80%', async () => {
    const { track, fill } = await render(50, 100);
    expect(fill.className).toContain('bg-accent');
    expect(track.getAttribute('aria-valuenow')).toBe('50');
  });

  it('turns warn at 80% and danger at 100%', async () => {
    expect((await render(80, 100)).fill.className).toContain('bg-warn');
    expect((await render(100, 100)).fill.className).toContain('bg-danger');
  });

  it('caps at 100 and handles zero max', async () => {
    expect((await render(150, 100)).track.getAttribute('aria-valuenow')).toBe('100');
    expect((await render(10, 0)).fill.className).toContain('bg-accent');
  });
});
