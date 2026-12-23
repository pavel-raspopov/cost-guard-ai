import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import {
  usageAggregatesResponseSchema,
  usageListResponseSchema,
  type UsageAggregatesResponse,
  type UsageListQuery,
  type UsageListResponse,
  type UsageRangeQuery,
} from '@costguard/shared';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../auth/auth.service';

function rangeParams(query: UsageRangeQuery): HttpParams {
  let params = new HttpParams();
  if (query.from) params = params.set('from', query.from);
  if (query.to) params = params.set('to', query.to);
  if (query.provider) params = params.set('provider', query.provider);
  if (query.model) params = params.set('model', query.model);
  if (query.source) params = params.set('source', query.source);
  return params;
}

/** UsageService — signal store for usage aggregates and transactions. */
@Injectable({ providedIn: 'root' })
export class UsageService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  private readonly aggregatesSignal = signal<UsageAggregatesResponse | null>(null);
  readonly aggregates = this.aggregatesSignal.asReadonly();

  private readonly listSignal = signal<UsageListResponse | null>(null);
  readonly list = this.listSignal.asReadonly();

  private readonly loadingSignal = signal(false);
  readonly loading = this.loadingSignal.asReadonly();

  private activeRequests = 0;

  private beginRequest(): void {
    this.activeRequests += 1;
    this.loadingSignal.set(true);
  }

  private endRequest(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    this.loadingSignal.set(this.activeRequests > 0);
  }

  async loadAggregates(query: UsageRangeQuery): Promise<UsageAggregatesResponse> {
    this.beginRequest();
    try {
      const raw = await firstValueFrom(
        this.http.get<unknown>(`${this.baseUrl}/usage/aggregates`, {
          params: rangeParams(query),
          withCredentials: true,
        }),
      );
      const parsed = usageAggregatesResponseSchema.parse(raw);
      this.aggregatesSignal.set(parsed);
      return parsed;
    } finally {
      this.endRequest();
    }
  }

  async loadTransactions(query: UsageListQuery): Promise<UsageListResponse> {
    this.beginRequest();
    try {
      const params = rangeParams(query)
        .set('limit', String(query.limit ?? 50))
        .set('offset', String(query.offset ?? 0));
      const raw = await firstValueFrom(
        this.http.get<unknown>(`${this.baseUrl}/usage`, {
          params,
          withCredentials: true,
        }),
      );
      const parsed = usageListResponseSchema.parse(raw);
      this.listSignal.set(parsed);
      return parsed;
    } finally {
      this.endRequest();
    }
  }

  exportUrl(query: UsageRangeQuery): string {
    return `${this.baseUrl}/usage/export.csv?${rangeParams(query).toString()}`;
  }
}
