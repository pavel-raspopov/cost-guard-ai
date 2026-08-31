import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { CgCard } from './cg-card';

@Component({
  imports: [CgCard],
  template: `<cg-card><p data-testid="content">hello</p></cg-card>`,
})
class Host {}

describe('CgCard', () => {
  it('projects content inside a surface panel', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const card = el.querySelector('cg-card > div')!;
    expect(card.className).toContain('bg-surface');
    expect(card.className).toContain('border-border');
    expect(el.querySelector('[data-testid="content"]')!.textContent).toContain('hello');
  });
});
