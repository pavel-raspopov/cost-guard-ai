import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { alertListResponseSchema, type AlertEvent } from '@costguard/shared';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../auth/auth.service';

/** AlertsService — read-only alert history (`GET /alerts`, newest first, API default limit 50). */
@Injectable({ providedIn: 'root' })
export class AlertsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  private readonly alertsSignal = signal<AlertEvent[]>([]);
  readonly alerts = this.alertsSignal.asReadonly();

  private readonly loadingSignal = signal(false);
  readonly loading = this.loadingSignal.asReadonly();

  async load(): Promise<void> {
    this.loadingSignal.set(true);
    try {
      const raw = await firstValueFrom(
        this.http.get<unknown>(`${this.baseUrl}/alerts`, { withCredentials: true }),
      );
      this.alertsSignal.set(alertListResponseSchema.parse(raw).alerts);
    } finally {
      this.loadingSignal.set(false);
    }
  }

  /** Drop locally cached rows for a deleted budget (FK cascade removes them server-side). */
  dropBudget(budgetId: string): void {
    this.alertsSignal.update((list) => list.filter((item) => item.budgetId !== budgetId));
  }
}
