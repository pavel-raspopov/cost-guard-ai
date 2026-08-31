import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { CgBadge } from './cg-badge';

@Component({
  imports: [CgBadge],
  template: `
    <cg-badge tone="accent">a</cg-badge>
    <cg-badge tone="warn">b</cg-badge>
    <cg-badge tone="danger">c</cg-badge>
    <cg-badge tone="info">d</cg-badge>
    <cg-badge>e</cg-badge>
  `,
})
class Host {}

describe('CgBadge', () => {
  it('maps tones to token classes and defaults to neutral', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const badges = (fixture.nativeElement as HTMLElement).querySelectorAll('cg-badge > span');
    expect(badges[0].className).toContain('bg-accent-soft');
    expect(badges[1].className).toContain('text-warn');
    expect(badges[2].className).toContain('text-danger');
    expect(badges[3].className).toContain('text-info');
    expect(badges[4].className).toContain('text-ink-2');
    expect(badges[0].textContent).toContain('a');
  });
});

