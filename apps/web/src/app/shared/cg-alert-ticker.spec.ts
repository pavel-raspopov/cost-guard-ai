import { TestBed } from '@angular/core/testing';
import { AlertTickerItem, CgAlertTicker } from './cg-alert-ticker';

describe('CgAlertTicker', () => {
  const render = async (items: AlertTickerItem[]) => {
    const fixture = TestBed.createComponent(CgAlertTicker);
    fixture.componentRef.setInput('items', items);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };

  it('shows a quiet placeholder when there are no alerts', async () => {
    const el = await render([]);
    expect(el.textContent).toContain('No alerts');
  });

  it('renders severity dot, message and uppercase severity label', async () => {
    const el = await render([{ severity: 'warn', message: 'AI budget at 82%' }]);
    const dot = el.querySelector('span.size-2')!;
    expect(dot.className).toContain('bg-warn');
    expect(el.textContent).toContain('AI budget at 82%');
    const label = el.querySelector('span.uppercase')!;
    expect(label.textContent).toContain('warn');
    expect(label.className).toContain('uppercase');
  });
});
