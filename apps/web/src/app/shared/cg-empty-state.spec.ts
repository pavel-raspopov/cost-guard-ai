import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { CgEmptyState } from './cg-empty-state';

@Component({
  imports: [CgEmptyState],
  template: `
    <cg-empty-state icon="🛰" title="No usage yet" message="Connect a provider to start the ledger.">
      <button type="button">Connect</button>
    </cg-empty-state>
  `,
})
class Host {}

describe('CgEmptyState', () => {
  it('renders icon, title, message and projected CTA', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No usage yet');
    expect(el.textContent).toContain('Connect a provider');
    expect(el.querySelector('button')!.textContent).toContain('Connect');
  });
});
