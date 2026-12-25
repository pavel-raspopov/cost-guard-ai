import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Budget, BudgetStatusListResponse } from '@costguard/shared';
import { API_BASE_URL } from '../auth/auth.service';
import { BudgetsService, sortBudgets } from './budgets.service';

const BASE_BUDGET: Budget = {
  id: '6a1d3f9b-2c4e-4d6f-8a70-9b1c2d3e4f50',
  name: 'Total monthly',
  scope: 'total',
  scopeRef: null,
  period: 'monthly',
  limitMicroUsd: 100_000_000,
  thresholds: [50, 80, 100],
  isActive: true,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

const SECOND_BUDGET: Budget = {
  id: '7b2e4a0c-3d5f-4e7a-9b81-0c2d3e4f5a61',
  name: 'OpenRouter weekly',
  scope: 'provider',
  scopeRef: 'openrouter',
  period: 'weekly',
  limitMicroUsd: 10_000_000,
  thresholds: [50, 80],
  isActive: true,
  createdAt: '2026-12-25T10:05:00.000Z',
  updatedAt: '2026-12-25T10:05:00.000Z',
};

const CREATED_BUDGET: Budget = {
  id: '8c3f5b1d-4e6a-4f8b-ac92-1d3e4f5a6b72',
  name: 'OpenRouter weekly',
  scope: 'provider',
  scopeRef: 'openrouter',
  period: 'weekly',
  limitMicroUsd: 20_000_000,
  thresholds: [50, 80],
  isActive: true,
  createdAt: '2026-12-25T10:10:00.000Z',
  updatedAt: '2026-12-25T10:10:00.000Z',
};

const STATUS: BudgetStatusListResponse = {
  timezone: 'UTC',
  generatedAt: '2026-12-25T10:00:00.000Z',
  budgets: [
    {
      budget: BASE_BUDGET,
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      spentMicroUsd: 120_000_000,
      remainingMicroUsd: -20_000_000,
      pctUsed: 120,
      thresholdsCrossed: [50, 80, 100],
      nextThresholdPct: null,
      status: 'over',
    },
    {
      budget: SECOND_BUDGET,
      periodKey: '2026-W52',
      periodStart: '2026-12-21',
      periodEnd: '2026-12-27',
      spentMicroUsd: 9_000_000,
      remainingMicroUsd: 1_000_000,
      pctUsed: 90,
      thresholdsCrossed: [50, 80],
      nextThresholdPct: 100,
      status: 'warning',
    },
  ],
};

const EMPTY_STATUS: BudgetStatusListResponse = {
  timezone: 'UTC',
  generatedAt: '2026-12-25T10:15:00.000Z',
  budgets: [],
};

describe('BudgetsService', () => {
  let http: HttpTestingController;
  let baseUrl: string;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    baseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => http.verify());

  // Let a resolved HTTP response advance to the follow-up GET issued by the service.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function loadInitial(service: BudgetsService): Promise<void> {
    const promise = service.load();
    http.expectOne(`${baseUrl}/budgets`).flush({ budgets: [BASE_BUDGET, SECOND_BUDGET] });
    http.expectOne(`${baseUrl}/budgets/status`).flush(STATUS);
    await promise;
  }

  it('sortBudgets puts active first, then createdAt asc, then id asc', () => {
    const inactiveOld = {
      ...BASE_BUDGET,
      id: 'a',
      isActive: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const activeLater = {
      ...SECOND_BUDGET,
      id: 'b',
      isActive: true,
      createdAt: '2026-12-26T00:00:00.000Z',
    };
    const activeEarly = {
      ...BASE_BUDGET,
      id: 'c',
      isActive: true,
      createdAt: '2026-12-25T00:00:00.000Z',
    };
    const activeEarlySameTime = {
      ...BASE_BUDGET,
      id: 'd',
      isActive: true,
      createdAt: '2026-12-25T00:00:00.000Z',
    };
    expect(
      sortBudgets([inactiveOld, activeLater, activeEarly, activeEarlySameTime]).map((b) => b.id),
    ).toEqual(['c', 'd', 'b', 'a']);
  });

  it('load() fetches budgets + status with credentials, parses both and stores them', async () => {
    const service = TestBed.inject(BudgetsService);
    const promise = service.load();
    const listReq = http.expectOne(`${baseUrl}/budgets`);
    const statusReq = http.expectOne(`${baseUrl}/budgets/status`);
    expect(listReq.request.method).toBe('GET');
    expect(statusReq.request.method).toBe('GET');
    expect(listReq.request.withCredentials).toBe(true);
    expect(statusReq.request.withCredentials).toBe(true);
    expect(service.loading()).toBe(true);
    listReq.flush({ budgets: [BASE_BUDGET, SECOND_BUDGET] });
    statusReq.flush(STATUS);
    await promise;
    expect(service.budgets()).toEqual([BASE_BUDGET, SECOND_BUDGET]);
    expect(service.statuses()).toEqual(STATUS.budgets);
    expect(service.loading()).toBe(false);
  });

  it('load() rejects contract drift and keeps previous state', async () => {
    const service = TestBed.inject(BudgetsService);
    const promise = service.load();
    http.expectOne(`${baseUrl}/budgets`).flush({ budgets: [{ id: 'bad' }] });
    http.expectOne(`${baseUrl}/budgets/status`).flush(STATUS);
    await expect(promise).rejects.toThrow();
    expect(service.budgets()).toEqual([]);
    expect(service.statuses()).toEqual([]);
    expect(service.loading()).toBe(false);
  });

  it('create() posts the validated body, inserts sorted, then refreshes status', async () => {
    const service = TestBed.inject(BudgetsService);
    await loadInitial(service);

    const promise = service.create({
      name: '  OpenRouter weekly  ',
      scope: 'provider',
      scopeRef: 'openrouter',
      period: 'weekly',
      limitUsd: '20',
      thresholds: [80, 50],
      isActive: true,
    });
    const post = http.expectOne(`${baseUrl}/budgets`);
    expect(post.request.method).toBe('POST');
    expect(post.request.withCredentials).toBe(true);
    expect(post.request.body).toEqual({
      name: 'OpenRouter weekly',
      scope: 'provider',
      scopeRef: 'openrouter',
      period: 'weekly',
      limitUsd: '20',
      thresholds: [50, 80],
      isActive: true,
    });
    post.flush({ budget: CREATED_BUDGET });
    await settle();

    const statusReq = http.expectOne(`${baseUrl}/budgets/status`);
    expect(statusReq.request.method).toBe('GET');
    expect(statusReq.request.withCredentials).toBe(true);
    const refreshed = {
      ...STATUS,
      budgets: [
        ...STATUS.budgets,
        {
          budget: CREATED_BUDGET,
          periodKey: '2026-W52',
          periodStart: '2026-12-21',
          periodEnd: '2026-12-27',
          spentMicroUsd: 0,
          remainingMicroUsd: 20_000_000,
          pctUsed: 0,
          thresholdsCrossed: [],
          nextThresholdPct: 50,
          status: 'ok' as const,
        },
      ],
    };
    statusReq.flush(refreshed);

    expect(await promise).toEqual(CREATED_BUDGET);
    expect(service.budgets()).toEqual([BASE_BUDGET, SECOND_BUDGET, CREATED_BUDGET]);
    expect(service.statuses()).toEqual(refreshed.budgets);
  });

  it('create() still resolves after a committed POST when the status refresh fails', async () => {
    const service = TestBed.inject(BudgetsService);
    await loadInitial(service);

    const promise = service.create({
      name: 'OpenRouter weekly',
      scope: 'provider',
      scopeRef: 'openrouter',
      period: 'weekly',
      limitUsd: '20',
      thresholds: [50, 80],
      isActive: true,
    });
    http.expectOne(`${baseUrl}/budgets`).flush({ budget: CREATED_BUDGET });
    await settle();
    http
      .expectOne(`${baseUrl}/budgets/status`)
      .flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });

    expect(await promise).toEqual(CREATED_BUDGET);
    expect(service.budgets()).toEqual([BASE_BUDGET, SECOND_BUDGET, CREATED_BUDGET]);
    expect(service.statuses()).toEqual(STATUS.budgets);
  });

  it('update() patches only the provided fields, replaces sorted and refreshes status', async () => {
    const service = TestBed.inject(BudgetsService);
    await loadInitial(service);

    const updated = {
      ...BASE_BUDGET,
      name: 'Renamed total',
      isActive: false,
      updatedAt: '2026-12-25T10:20:00.000Z',
    };
    const promise = service.update(BASE_BUDGET.id, { name: 'Renamed total', isActive: false });
    const patch = http.expectOne(`${baseUrl}/budgets/${BASE_BUDGET.id}`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.withCredentials).toBe(true);
    expect(patch.request.body).toEqual({ name: 'Renamed total', isActive: false });
    patch.flush({ budget: updated });
    await settle();

    const statusReq = http.expectOne(`${baseUrl}/budgets/status`);
    const refreshed = {
      ...STATUS,
      budgets: [
        STATUS.budgets[1],
        {
          ...STATUS.budgets[0],
          budget: updated,
        },
      ],
    };
    statusReq.flush(refreshed);

    expect(await promise).toEqual(updated);
    expect(service.budgets()).toEqual([SECOND_BUDGET, updated]);
    expect(service.statuses()).toEqual(refreshed.budgets);
  });

  it('update() still resolves after a committed PATCH when the status refresh fails', async () => {
    const service = TestBed.inject(BudgetsService);
    await loadInitial(service);

    const updated = { ...BASE_BUDGET, isActive: false };
    const promise = service.update(BASE_BUDGET.id, { isActive: false });
    const patch = http.expectOne(`${baseUrl}/budgets/${BASE_BUDGET.id}`);
    expect(patch.request.body).toEqual({ isActive: false });
    patch.flush({ budget: updated });
    await settle();
    http
      .expectOne(`${baseUrl}/budgets/status`)
      .flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });

    expect(await promise).toEqual(updated);
    expect(service.budgets()).toEqual([SECOND_BUDGET, updated]);
    expect(service.statuses()).toEqual(STATUS.budgets);
  });

  it('remove() deletes, filters budgets + statuses and refreshes status', async () => {
    const service = TestBed.inject(BudgetsService);
    await loadInitial(service);

    const promise = service.remove(BASE_BUDGET.id);
    const del = http.expectOne(`${baseUrl}/budgets/${BASE_BUDGET.id}`);
    expect(del.request.method).toBe('DELETE');
    expect(del.request.withCredentials).toBe(true);
    del.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    const statusReq = http.expectOne(`${baseUrl}/budgets/status`);
    statusReq.flush(EMPTY_STATUS);

    await expect(promise).resolves.toBeUndefined();
    expect(service.budgets()).toEqual([SECOND_BUDGET]);
    expect(service.statuses()).toEqual([]);
  });

  it('remove() still resolves after a committed DELETE when the status refresh fails', async () => {
    const service = TestBed.inject(BudgetsService);
    await loadInitial(service);

    const promise = service.remove(BASE_BUDGET.id);
    const del = http.expectOne(`${baseUrl}/budgets/${BASE_BUDGET.id}`);
    del.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http
      .expectOne(`${baseUrl}/budgets/status`)
      .flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });

    await expect(promise).resolves.toBeUndefined();
    expect(service.budgets()).toEqual([SECOND_BUDGET]);
    expect(service.statuses()).toEqual([STATUS.budgets[1]]);
  });
});
