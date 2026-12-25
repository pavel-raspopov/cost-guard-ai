import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';

/**
 * cg-dialog — native <dialog> modal with token styling and a11y wiring.
 * Drive visibility through the `open` input; `closed` fires once when the user
 * dismisses (close button, Escape, backdrop click). Programmatic open→false
 * closes silently. Set `dismissible=false` while a save/delete is in flight.
 */
@Component({
  selector: 'cg-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dlg
      class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-border bg-surface p-0 text-ink shadow-card backdrop:bg-bg/70"
      [attr.aria-label]="title()"
      (cancel)="onCancel($event)"
      (click)="onBackdrop($event)"
    >
      <div class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 class="text-base font-semibold text-ink">{{ title() }}</h2>
        <button
          type="button"
          aria-label="Close dialog"
          [disabled]="!dismissible()"
          class="rounded-md px-2 py-1 text-lg leading-none text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          (click)="requestClose()"
        >
          ×
        </button>
      </div>
      <div class="max-h-[80vh] overflow-y-auto p-5">
        <ng-content />
      </div>
    </dialog>
  `,
})
export class CgDialog {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly dismissible = input(true);
  readonly closed = output<void>();

  private readonly dlg = viewChild<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const shouldOpen = this.open();
      const el = this.dlg()?.nativeElement;
      if (!el) return;
      if (shouldOpen && !el.open) {
        if (typeof el.showModal === 'function') el.showModal();
        else el.setAttribute('open', '');
      } else if (!shouldOpen && el.open) {
        if (typeof el.close === 'function') el.close();
        else el.removeAttribute('open');
      }
    });
  }

  protected onCancel(event: Event): void {
    // Always prevent native auto-close so visibility stays controlled by `open`.
    event.preventDefault();
    this.requestClose();
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === this.dlg()?.nativeElement) this.requestClose();
  }

  protected requestClose(): void {
    if (!this.dismissible()) return;
    const el = this.dlg()?.nativeElement;
    if (!el) return;
    if (typeof el.close === 'function') el.close();
    else el.removeAttribute('open');
    this.closed.emit();
  }
}
