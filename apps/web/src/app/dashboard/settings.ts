import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { createConnectionSchema, formatUsd, type Connection } from '@costguard/shared';
import { ConnectionsService } from '../connections/connections.service';
import { CgBadge, CgButton, CgCard, CgEmptyState } from '../shared';

const INPUT_CLASS =
  'mt-1 w-full rounded-md border border-border bg-surface-2 px-3 py-3 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** Settings — provider connections: add an OpenRouter key, first sync, status, manual sync. */
@Component({
  selector: 'cg-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CgBadge, CgButton, CgCard, CgEmptyState],
  template: `
    <div class="space-y-8">
      <div>
        <h1 class="text-lg font-semibold text-ink">Settings</h1>
        <p class="mt-1 text-sm text-ink-2">Provider connections and usage sync.</p>
      </div>

      <cg-card>
        <h2 class="text-sm font-semibold text-ink">Provider connections</h2>
        <p class="mt-1 text-sm text-ink-2">
          Keys are encrypted server-side (AES-256-GCM) and never returned to the browser.
        </p>

        @if (error(); as err) {
          <p
            role="alert"
            class="mt-4 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-danger"
          >
            {{ err }}
          </p>
        }
        @if (notice(); as msg) {
          <p
            role="status"
            aria-live="polite"
            class="mt-4 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-accent-strong"
          >
            {{ msg }}
          </p>
        }

        <form class="mt-5 grid gap-4 sm:grid-cols-2" (submit)="submit($event)" novalidate>
          <label class="block">
            <span class="text-xs font-medium uppercase tracking-widest text-ink-3">Label</span>
            <input
              [class]="inputClass"
              type="text"
              name="label"
              autocomplete="off"
              maxlength="60"
              required
              [value]="label()"
              (input)="label.set(input($event))"
              placeholder="My OpenRouter key"
            />
          </label>
          <label class="block">
            <span class="text-xs font-medium uppercase tracking-widest text-ink-3">
              OpenRouter API key
            </span>
            <input
              [class]="inputClass"
              type="password"
              name="apiKey"
              autocomplete="off"
              maxlength="300"
              required
              [value]="apiKey()"
              (input)="apiKey.set(input($event))"
              placeholder="sk-or-v1-…"
            />
          </label>
          <div class="flex justify-end sm:col-span-2">
            <button cg-button variant="primary" type="submit" [disabled]="busy()">
              {{ busy() ? 'Saving & syncing…' : 'Add connection' }}
            </button>
          </div>
        </form>

        <div class="mt-6 border-t border-border pt-4">
          @if (connections.loading() && connections.connections().length === 0) {
            <p class="text-sm text-ink-2">Loading connections…</p>
          } @else if (connections.connections().length === 0) {
            <cg-empty-state
              icon="🔌"
              title="No provider connections yet"
              message="Paste an OpenRouter API key above — the first sync captures your cumulative usage snapshot."
            />
          } @else {
            <ul class="divide-y divide-border">
              @for (conn of connections.connections(); track conn.id) {
                <li class="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="truncate text-sm font-medium text-ink">{{ conn.label }}</span>
                      <cg-badge tone="info">{{ conn.provider }}</cg-badge>
                      <cg-badge [tone]="conn.isActive ? 'accent' : 'neutral'">
                        {{ conn.isActive ? 'Active' : 'Inactive' }}
                      </cg-badge>
                    </div>
                    <p class="mt-1 text-xs text-ink-3">
                      @if (conn.lastSyncedAt) {
                        Last synced
                        <time class="num" [attr.datetime]="conn.lastSyncedAt">
                          {{ lastSynced(conn) }}
                        </time>
                      } @else {
                        Never synced
                      }
                    </p>
                  </div>
                  <button
                    cg-button
                    variant="secondary"
                    type="button"
                    [disabled]="syncingId() === conn.id"
                    (click)="syncNow(conn.id)"
                  >
                    {{ syncingId() === conn.id ? 'Syncing…' : 'Sync now' }}
                  </button>
                </li>
              }
            </ul>
          }
        </div>
      </cg-card>
    </div>
  `,
})
export class SettingsPage implements OnInit {
  protected readonly connections = inject(ConnectionsService);

  protected readonly inputClass = INPUT_CLASS;
  protected readonly label = signal('My OpenRouter key');
  protected readonly apiKey = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly syncingId = signal<string | null>(null);

  ngOnInit(): void {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.error.set(null);
    try {
      await this.connections.load();
    } catch (err) {
      this.error.set(this.message(err, 'Could not load connections. Try again.'));
    }
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(null);
    this.notice.set(null);

    const parsed = createConnectionSchema.safeParse({
      provider: 'openrouter',
      label: this.label(),
      apiKey: this.apiKey(),
    });
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0]?.message ?? 'Check the label and API key.');
      return;
    }

    this.busy.set(true);
    try {
      const created = await this.connections.create(parsed.data);
      this.apiKey.set('');
      this.notice.set(`Connected “${created.label}” and synced usage.`);
    } catch (err) {
      this.error.set(this.message(err, 'Could not save the connection. Try again.'));
    } finally {
      this.busy.set(false);
    }
  }

  async syncNow(id: string): Promise<void> {
    this.error.set(null);
    this.notice.set(null);
    this.syncingId.set(id);
    try {
      const result = await this.connections.sync(id);
      this.notice.set(
        result.synced
          ? `Synced — added ${formatUsd(result.deltaMicroUsd)}.`
          : 'Up to date — no new usage.',
      );
    } catch (err) {
      this.error.set(this.message(err, 'Sync failed. Try again.'));
    } finally {
      this.syncingId.set(null);
    }
  }

  protected lastSynced(connection: Connection): string {
    if (!connection.lastSyncedAt) return 'Never synced';
    const date = new Date(connection.lastSyncedAt);
    if (Number.isNaN(date.getTime())) return connection.lastSyncedAt;
    const iso = date.toISOString();
    return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
  }

  protected input(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private message(err: unknown, fallback: string): string {
    const apiMessage = (err as { error?: { message?: unknown } } | null)?.error?.message;
    const fromApi =
      typeof apiMessage === 'string'
        ? apiMessage
        : Array.isArray(apiMessage)
          ? apiMessage.join(', ')
          : null;
    const fromError = err instanceof Error && err.message ? err.message : null;
    return fromApi ?? fromError ?? fallback;
  }
}
