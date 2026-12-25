import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { AlertEvent } from '@costguard/shared';
import { API_BASE_URL } from '../auth/auth.service';
import { AlertsService } from './alerts.service';

const BUDGET_ID = '6a1d3f9b-2c4e-4d6f-8a70-9b1c2d3e4f50';
const SECOND_BUDGET_ID = '7b2e4a0c-3d5f-4e7a-9b81-0c2d3e4f5a61';

const ALERT: AlertEvent = {
  id: '9d4a6c2e-5f7b-4a9c-bda3-2e4f5a6b7c83',
  budgetId: BUDGET_ID,
  budgetName: 'Total monthly',
  thresholdPct: 80,
  periodKey: '2026-12',
  message: 'Total monthly reached 80% of its limit',
  deliveredAt: '2026-12-25T10:00:00.000Z',
  createdAt: '2026-12-25T10:00:00.000Z',
};

const SECOND_ALERT: AlertEvent = {
  ...ALERT,
  id: 'a05b7d3f-6a8c-4b0d-8ce4-3f5a6b7c8d94',
  budgetId: SECOND_BUDGET_ID,
  budgetName: 'OpenRouter weekly',
  thresholdPct: 100,
  periodKey: '2026-W52',
  message: 'OpenRouter weekly reached 100% of its limit',
  deliveredAt: '2026-12-25T11:00:00.000Z',
  createdAt: '2026-12-25T11:00:00.000Z',
};

describe('AlertsService', () => {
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

  it('load() GETs /alerts with credentials, parses and stores the list', async () => {
    const service = TestBed.inject(AlertsService);
    const promise = service.load();
    const req = http.expectOne(`${baseUrl}/alerts`);
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    expect(service.loading()).toBe(true);
    req.flush({ alerts: [ALERT, SECOND_ALERT] });
    await promise;
    expect(service.alerts()).toEqual([ALERT, SECOND_ALERT]);
    expect(service.loading()).toBe(false);
  });

  it('load() rejects contract drift and keeps previous alerts', async () => {
    const service = TestBed.inject(AlertsService);
    const first = service.load();
    http.expectOne(`${baseUrl}/alerts`).flush({ alerts: [ALERT] });
    await first;
    expect(service.alerts()).toEqual([ALERT]);

    const promise = service.load();
    http.expectOne(`${baseUrl}/alerts`).flush({ alerts: [{ id: 'bad' }] });
    await expect(promise).rejects.toThrow();
    expect(service.alerts()).toEqual([ALERT]);
    expect(service.loading()).toBe(false);
  });

  it('dropBudget removes only rows for that budget id', async () => {
    const service = TestBed.inject(AlertsService);
    const promise = service.load();
    http.expectOne(`${baseUrl}/alerts`).flush({ alerts: [ALERT, SECOND_ALERT] });
    await promise;

    service.dropBudget(BUDGET_ID);
    expect(service.alerts()).toEqual([SECOND_ALERT]);
  });
});
