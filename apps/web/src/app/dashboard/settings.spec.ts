import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Connection, SyncConnectionResponse } from '@costguard/shared';
import { ConnectionsService } from '../connections/connections.service';
import { SettingsPage } from './settings';

const CONNECTION: Connection = {
  id: '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f',
  provider: 'openrouter',
  label: 'My OpenRouter key',
  lastSnapshotUsageMicroUsd: 12_000_000,
  lastSyncedAt: '2026-12-23T12:00:00.000Z',
  isActive: true,
  createdAt: '2026-12-23T09:00:00.000Z',
};

describe('SettingsPage', () => {
  const listSignal = signal<Connection[]>([]);
  const loadingSignal = signal(false);
  const connectionsMock = {
    connections: listSignal.asReadonly(),
    loading: loadingSignal.asReadonly(),
    load: vi.fn(),
    create: vi.fn(),
    sync: vi.fn(),
  };

  beforeEach(async () => {
    listSignal.set([]);
    loadingSignal.set(false);
    connectionsMock.load = vi.fn(async () => listSignal());
    connectionsMock.create = vi.fn(async () => CONNECTION);
    connectionsMock.sync = vi.fn(async (): Promise<SyncConnectionResponse> => {
      const updated = { ...CONNECTION, lastSnapshotUsageMicroUsd: 12_500_000 };
      listSignal.set([updated]);
      return { connection: updated, synced: true, deltaMicroUsd: 500_000 };
    });

    await TestBed.configureTestingModule({
      imports: [SettingsPage],
      providers: [{ provide: ConnectionsService, useValue: connectionsMock }],
    }).compileComponents();
  });

  const render = async () => {
    const fixture = TestBed.createComponent(SettingsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const fillAndClickSubmit = async (
    fixture: Awaited<ReturnType<typeof render>>['fixture'],
    el: HTMLElement,
    label: string,
    apiKey: string,
  ) => {
    const inputs = el.querySelectorAll('input');
    const setVal = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    setVal(inputs[0] as HTMLInputElement, label);
    setVal(inputs[1] as HTMLInputElement, apiKey);
    fixture.detectChanges();
    const button = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(button).not.toBeNull();
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('loads connections on init and shows an empty state when none exist', async () => {
    const { el } = await render();
    expect(connectionsMock.load).toHaveBeenCalled();
    expect(el.textContent).toContain('Settings');
    expect(el.textContent).toContain('No provider connections yet');
    expect(el.querySelector('button[type="submit"]')).not.toBeNull();
  });

  it('submits the add form via the real submit button, clears the key, and shows status', async () => {
    const { fixture, el } = await render();
    await fillAndClickSubmit(fixture, el, 'Team key', 'sk-or-v1-fixture-key');

    expect(connectionsMock.create).toHaveBeenCalledWith({
      provider: 'openrouter',
      label: 'Team key',
      apiKey: 'sk-or-v1-fixture-key',
    });
    expect((el.querySelectorAll('input')[1] as HTMLInputElement).value).toBe('');
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Connected');
  });

  it('rejects an empty API key with a client-side alert and no service call', async () => {
    const { fixture, el } = await render();
    await fillAndClickSubmit(fixture, el, 'Team key', '');
    expect(connectionsMock.create).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toBeTruthy();
  });

  it('surfaces the API error message from the HttpErrorResponse body shape', async () => {
    connectionsMock.create = vi.fn(async () => {
      throw { error: { message: 'OpenRouter rejected the API key' }, status: 422 };
    });
    const { fixture, el } = await render();
    await fillAndClickSubmit(fixture, el, 'Bad key', 'sk-or-v1-bad');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'OpenRouter rejected the API key',
    );
  });

  it('renders connections and syncs via the Sync now button', async () => {
    listSignal.set([CONNECTION]);
    const { fixture, el } = await render();
    expect(el.textContent).toContain('My OpenRouter key');
    expect(el.textContent).toContain('Active');
    expect(el.textContent).toContain('2026-12-23 12:00 UTC');
    const syncButton = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Sync now'),
    ) as HTMLButtonElement;
    expect(syncButton).not.toBeNull();
    syncButton.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(connectionsMock.sync).toHaveBeenCalledWith(CONNECTION.id);
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Synced');
  });

  it('shows an alert when loading connections fails', async () => {
    connectionsMock.load = vi.fn(async () => {
      throw { error: { message: 'Could not load connections' }, status: 500 };
    });
    const { el } = await render();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load connections',
    );
  });
});
