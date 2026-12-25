import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CgDialog } from './cg-dialog';

@Component({
  imports: [CgDialog],
  template: `
    <cg-dialog
      [open]="open()"
      title="Add subscription"
      [dismissible]="dismissible()"
      (closed)="onClosed()"
    >
      <p>Dialog body</p>
    </cg-dialog>
  `,
})
class Host {
  readonly open = signal(false);
  readonly dismissible = signal(true);
  closedCount = 0;
  onClosed(): void {
    this.closedCount += 1;
    this.open.set(false);
  }
}

describe('CgDialog', () => {
  beforeEach(async () => {
    // jsdom does not implement showModal/close on <dialog>; mirror open attribute.
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  });

  const render = async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  it('opens the native dialog when open flips true and renders title + projected body', async () => {
    const { fixture, el } = await render();
    const dialog = el.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.hasAttribute('open')).toBe(false);

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(el.textContent).toContain('Add subscription');
    expect(el.textContent).toContain('Dialog body');
  });

  it('emits closed once on the close button and closes the dialog', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const closeBtn = el.querySelector('button[aria-label="Close dialog"]') as HTMLButtonElement;
    expect(closeBtn).not.toBeNull();
    closeBtn.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.closedCount).toBe(1);
    expect((el.querySelector('dialog') as HTMLDialogElement).hasAttribute('open')).toBe(false);
  });

  it('emits closed on Escape (cancel event) and on backdrop click', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = el.querySelector('dialog') as HTMLDialogElement;

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(fixture.componentInstance.closedCount).toBe(1);

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(fixture.componentInstance.closedCount).toBe(2);
  });

  it('ignores Escape/backdrop/close while not dismissible', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.dismissible.set(false);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = el.querySelector('dialog') as HTMLDialogElement;

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    (el.querySelector('button[aria-label="Close dialog"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.closedCount).toBe(0);
    expect(dialog.hasAttribute('open')).toBe(true);
  });
});
