import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import {
  connectionListResponseSchema,
  connectionResponseSchema,
  createConnectionSchema,
  syncConnectionResponseSchema,
  type Connection,
  type CreateConnectionInput,
  type SyncConnectionResponse,
} from '@costguard/shared';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../auth/auth.service';

/**
 * ConnectionsService — signal store for provider connections.
 * Mutations use httpOnly cookie credentials; every response is zod-parsed
 * against the shared contract before entering app state.
 */
@Injectable({ providedIn: 'root' })
export class ConnectionsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  private readonly connectionsSignal = signal<Connection[]>([]);
  readonly connections = this.connectionsSignal.asReadonly();

  private readonly loadingSignal = signal(false);
  readonly loading = this.loadingSignal.asReadonly();

  async load(): Promise<Connection[]> {
    this.loadingSignal.set(true);
    try {
      const raw = await firstValueFrom(
        this.http.get<unknown>(`${this.baseUrl}/connections`, { withCredentials: true }),
      );
      const parsed = connectionListResponseSchema.parse(raw);
      this.connectionsSignal.set(parsed.connections);
      return parsed.connections;
    } finally {
      this.loadingSignal.set(false);
    }
  }

  async create(input: CreateConnectionInput): Promise<Connection> {
    const body = createConnectionSchema.parse(input);
    const raw = await firstValueFrom(
      this.http.post<unknown>(`${this.baseUrl}/connections`, body, { withCredentials: true }),
    );
    const parsed = connectionResponseSchema.parse(raw);
    this.connectionsSignal.update((list) => [...list, parsed.connection]);
    return parsed.connection;
  }

  async sync(id: string): Promise<SyncConnectionResponse> {
    const raw = await firstValueFrom(
      this.http.post<unknown>(
        `${this.baseUrl}/connections/${encodeURIComponent(id)}/sync`,
        {},
        { withCredentials: true },
      ),
    );
    const parsed = syncConnectionResponseSchema.parse(raw);
    this.connectionsSignal.update((list) =>
      list.map((connection) =>
        connection.id === parsed.connection.id ? parsed.connection : connection,
      ),
    );
    return parsed;
  }
}
