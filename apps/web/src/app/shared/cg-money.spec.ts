import { TestBed } from '@angular/core/testing';
import { CgMoney } from './cg-money';

describe('CgMoney', () => {
  const render = async (value: number, compact = false) => {
    const fixture = TestBed.createComponent(CgMoney);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('compact', compact);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('span')!.textContent!.trim();
  };

  it('formats sub-cent amounts with 6 decimals', async () => {
    expect(await render(400)).toBe('$0.000400');
  });

  it('formats regular amounts with 2 decimals', async () => {
    expect(await render(12_340_100)).toBe('$12.34');
  });

  it('compacts thousands', async () => {
    expect(await render(1_234_000_000, true)).toBe('$1.2k');
  });

  it('keeps negatives and zero sane', async () => {
    expect(await render(-2_500_000)).toBe('-$2.50');
    // formatUsd renders < $0.01 with 6 dp — zero included.
    expect(await render(0)).toBe('$0.000000');
  });
});
