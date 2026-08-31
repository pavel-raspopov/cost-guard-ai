import { Component, signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { PREVIEW_USER, TelegramService } from './telegram.service';
import { TelegramShell } from './shell';

@Component({ template: '' })
class DummyPage {}

describe('TelegramShell', () => {
  // Holder object (observation #5): mutate the captured object per test.
  const telegramMock = {
    user: signal(PREVIEW_USER),
    previewMode: signal(true),
    status: signal<'connecting' | 'ready'>('ready'),
    bootstrap: vi.fn(async () => undefined),
  };

  beforeEach(async () => {
    telegramMock.bootstrap = vi.fn(async () => undefined);
    telegramMock.previewMode.set(true);
    await TestBed.configureTestingModule({
      imports: [TelegramShell],
      providers: [
        provideRouter([
          { path: 'telegram', component: DummyPage },
          { path: 'telegram/budgets', component: DummyPage },
          { path: 'telegram/settings', component: DummyPage },
        ]),
        { provide: TelegramService, useValue: telegramMock },
      ],
    }).compileComponents();
  });

  async function render(url: string): Promise<HTMLElement> {
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    const fixture = TestBed.createComponent(TelegramShell);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('bootstraps the Telegram session exactly once', async () => {
    await render('/telegram');
    expect(telegramMock.bootstrap).toHaveBeenCalledTimes(1);
  });

  it('shows the preview-mode banner outside Telegram', async () => {
    const el = await render('/telegram');
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Preview mode');
  });

  it('hides the preview-mode banner when a real session exists', async () => {
    telegramMock.previewMode.set(false);
    const el = await render('/telegram');
    expect(el.querySelector('[role="status"]')).toBeNull();
  });

  it('renders the three bottom-nav tabs and highlights the active one', async () => {
    const el = await render('/telegram/budgets');
    const links = el.querySelectorAll('nav a');
    expect(links.length).toBe(3);
    expect(links[1]?.classList.contains('text-accent')).toBe(true);
    expect(links[0]?.classList.contains('text-accent')).toBe(false);
  });
});
