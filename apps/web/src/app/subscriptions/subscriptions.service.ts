import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import {
  buildSubscriptionRollup,
  createSubscriptionSchema,
  subscriptionListResponseSchema,
  subscriptionResponseSchema,
  subscriptionRollupResponseSchema,
  updateSubscriptionSchema,
  type CreateSubscriptionInput,
  type Subscription,
  type SubscriptionRollupResponse,
  type UpdateSubscriptionInput,
} from '@costguard/shared';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../auth/auth.service';

/** Match API order: active first, createdAt asc, id asc. */
export function sortSubscriptions(list: readonly Subscription[]): Subscription[] {
  return [...list].sort(
    (a, b) =>
      Number(b.isActive) - Number(a.isActive) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

/**
 * SubscriptionsService — signal store for subscriptions and their active-only
 * monthly rollup. Mutations use httpOnly cookie credentials and every response
 * is zod-parsed against the shared contract before entering app state.
 */
@Injectable({ providedIn: 'root' })
export class SubscriptionsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  private readonly subscriptionsSignal = signal<Subscription[]>([]);
  readonly subscriptions = this.subscriptionsSignal.asReadonly();

  private readonly rollupSignal = signal<SubscriptionRollupResponse | null>(null);
  readonly rollup = this.rollupSignal.asReadonly();

  private readonly loadingSignal = signal(false);
  readonly loading = this.loadingSignal.asReadonly();

  async load(): Promise<void> {
    this.loadingSignal.set(true);
    try {
      const [listRaw, rollupRaw] = await Promise.all([
        firstValueFrom(
          this.http.get<unknown>(`${this.baseUrl}/subscriptions`, { withCredentials: true }),
        ),
        firstValueFrom(
          this.http.get<unknown>(`${this.baseUrl}/subscriptions/rollup`, {
            withCredentials: true,
          }),
        ),
      ]);
      const list = subscriptionListResponseSchema.parse(listRaw);
      const rollup = subscriptionRollupResponseSchema.parse(rollupRaw);
      this.subscriptionsSignal.set(list.subscriptions);
      this.rollupSignal.set(rollup);
    } finally {
      this.loadingSignal.set(false);
    }
  }

  async create(input: CreateSubscriptionInput): Promise<Subscription> {
    const body = createSubscriptionSchema.parse(input);
    const raw = await firstValueFrom(
      this.http.post<unknown>(`${this.baseUrl}/subscriptions`, body, { withCredentials: true }),
    );
    const { subscription } = subscriptionResponseSchema.parse(raw);
    this.subscriptionsSignal.update((list) => sortSubscriptions([...list, subscription]));
    this.recomputeRollup();
    await this.refreshRollup();
    return subscription;
  }

  async update(id: string, input: UpdateSubscriptionInput): Promise<Subscription> {
    const body = updateSubscriptionSchema.parse(input);
    const raw = await firstValueFrom(
      this.http.patch<unknown>(`${this.baseUrl}/subscriptions/${encodeURIComponent(id)}`, body, {
        withCredentials: true,
      }),
    );
    const { subscription } = subscriptionResponseSchema.parse(raw);
    this.subscriptionsSignal.update((list) =>
      sortSubscriptions(list.map((item) => (item.id === subscription.id ? subscription : item))),
    );
    this.recomputeRollup();
    await this.refreshRollup();
    return subscription;
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${this.baseUrl}/subscriptions/${encodeURIComponent(id)}`, {
        withCredentials: true,
      }),
    );
    this.subscriptionsSignal.update((list) => list.filter((item) => item.id !== id));
    this.recomputeRollup();
    await this.refreshRollup();
  }

  /**
   * Derive the rollup from the already-parsed list so a mutation never rejects
   * after the server committed it. The server refresh below overwrites this when
   * it succeeds; `load()` remains the strict full-state fetch.
   */
  private recomputeRollup(): void {
    this.rollupSignal.set(buildSubscriptionRollup(this.subscriptionsSignal()));
  }

  private async refreshRollup(): Promise<void> {
    try {
      const raw = await firstValueFrom(
        this.http.get<unknown>(`${this.baseUrl}/subscriptions/rollup`, { withCredentials: true }),
      );
      this.rollupSignal.set(subscriptionRollupResponseSchema.parse(raw));
    } catch {
      // Best-effort only: keep the locally derived rollup instead of failing the mutation.
    }
  }
}
