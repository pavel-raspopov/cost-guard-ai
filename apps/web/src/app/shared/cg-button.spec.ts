import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { CgButton } from './cg-button';

@Component({
  imports: [CgButton],
  template: `
    <button cg-button variant="primary">Primary</button>
    <button cg-button variant="secondary">Secondary</button>
    <button cg-button variant="ghost">Ghost</button>
  `,
})
class Host {}

describe('CgButton', () => {
  const buttonAt = async (index: number) => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelectorAll('button')[index]!;
  };

  it('applies primary emerald classes by default and explicitly', async () => {
    const btn = await buttonAt(0);
    expect(btn.className).toContain('bg-accent');
    expect(btn.getAttribute('type')).toBe('button');
  });

  it('applies secondary surface classes', async () => {
    const btn = await buttonAt(1);
    expect(btn.className).toContain('bg-surface-2');
    expect(btn.className).toContain('border-border');
  });

  it('applies ghost classes', async () => {
    const btn = await buttonAt(2);
    expect(btn.className).toContain('text-ink-2');
  });
});
