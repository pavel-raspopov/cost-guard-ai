import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import {
  budgetListResponseSchema,
  budgetResponseSchema,
  budgetStatusListResponseSchema,
  createBudgetSchema,
  updateBudgetSchema,
  type Budget,
  type BudgetStatus,
  type CreateBudgetInput,
  type UpdateBudgetInput,
} from '@costguard/shared';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../auth/auth.service';

/** Match API order: active first, createdAt asc, id asc. */
export function sortBudgets(list: readonly Budget[]): Budget[] {
  return [...list].sort(
    (a, b) =>
      Number(b.isActive) - Number(a.isActive) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

/**
 * BudgetsService — signal store for `/budgets` + `/budgets/status`.
 * Mutations apply the parsed budget locally and refresh status best-effort so a
 * post-commit refresh failure never rejects a successful mutation.
 */
@Injectable({ providedIn: 'root' })
export class BudgetsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  private readonly budgetsSignal = signal<Budget[]>([]);
  readonly budgets = this.budgetsSignal.asReadonly();

  private readonly statusesSignal = signal<BudgetStatus[]>([]);
  readonly statuses = this.statusesSignal.asReadonly();

  private readonly loadingSignal = signal(false);
  readonly loading = this.loadingSignal.asReadonly();

  async load(): Promise<void> {
    this.loadingSignal.set(true);
    try {
      const [listRaw, statusRaw] = await Promise.all([
        firstValueFrom(
          this.http.get<unknown>(`${this.baseUrl}/budgets`, { withCredentials: true }),
        ),
        firstValueFrom(
          this.http.get<unknown>(`${this.baseUrl}/budgets/status`, { withCredentials: true }),
        ),
      ]);
      const list = budgetListResponseSchema.parse(listRaw);
      const status = budgetStatusListResponseSchema.parse(statusRaw);
      this.budgetsSignal.set(list.budgets);
      this.statusesSignal.set(status.budgets);
    } finally {
      this.loadingSignal.set(false);
    }
  }

  async create(input: CreateBudgetInput): Promise<Budget> {
    const body = createBudgetSchema.parse(input);
    const raw = await firstValueFrom(
      this.http.post<unknown>(`${this.baseUrl}/budgets`, body, { withCredentials: true }),
    );
    const { budget } = budgetResponseSchema.parse(raw);
    this.budgetsSignal.update((list) => sortBudgets([...list, budget]));
    await this.refreshStatus();
    return budget;
  }

  async update(id: string, input: UpdateBudgetInput): Promise<Budget> {
    const body = updateBudgetSchema.parse(input);
    const raw = await firstValueFrom(
      this.http.patch<unknown>(`${this.baseUrl}/budgets/${encodeURIComponent(id)}`, body, {
        withCredentials: true,
      }),
    );
    const { budget } = budgetResponseSchema.parse(raw);
    this.budgetsSignal.update((list) =>
      sortBudgets(list.map((item) => (item.id === budget.id ? budget : item))),
    );
    await this.refreshStatus();
    return budget;
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(`${this.baseUrl}/budgets/${encodeURIComponent(id)}`, {
        withCredentials: true,
      }),
    );
    this.budgetsSignal.update((list) => list.filter((item) => item.id !== id));
    this.statusesSignal.update((list) => list.filter((item) => item.budget.id !== id));
    await this.refreshStatus();
  }

  /** Best-effort status refresh: keep last known statuses if it fails. */
  private async refreshStatus(): Promise<void> {
    try {
      const raw = await firstValueFrom(
        this.http.get<unknown>(`${this.baseUrl}/budgets/status`, { withCredentials: true }),
      );
      const status = budgetStatusListResponseSchema.parse(raw);
      this.statusesSignal.set(status.budgets);
    } catch {
      // Keep the locally mutated budgets list; statuses refresh on the next Retry/reload.
    }
  }
}
