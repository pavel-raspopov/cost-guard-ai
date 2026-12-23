import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { UsageAggregatesResponse, UsageListResponse } from '@costguard/shared';
import { API_BASE_URL } from '../auth/auth.service';
import { UsageService } from './usage.service';

const AGGREGATES: UsageAggregatesResponse = {
  range: { from: '2026-12-01', to: '2026-12-23', timezone: 'UTC' },
  totals: { costMicroUsd: 13_750_000, transactions: 2, tokensPrompt: 0, tokensCompletion: 0 },
  byDay: [{ date: '2026-12-23', costMicroUsd: 13_750_000, transactions: 2 }],
  byModel: [
    { model: 'gpt-test', provider: 'openai', costMicroUsd: 11_250_000, transactions: 1 },
    { model: null, provider: 'openrouter', costMicroUsd: 2_500_000, transactions: 1 },
  ],
  byProvider: [
    { provider: 'openai', costMicroUsd: 11_250_000, transactions: 1 },
    { provider: 'openrouter', costMicroUsd: 2_500_000, transactions: 1 },
  ],
};

const LIST: UsageListResponse = {
  transactions: [
    {
      id: '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f',
      connectionId: null,
      provider: 'openai',
      model: 'gpt-test',
      source: 'manual',
      tokensPrompt: 0,
      tokensCompletion: 0,
      costMicroUsd: 11_250_000,
      occurredAt: '2026-12-23T12:00:00.000Z',
      note: null,
      createdAt: '2026-12-23T12:00:00.000Z',
    },
  ],
  total: 1,
};

describe('UsageService', () => {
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

  it('loadAggregates() sends range params with credentials and stores the parsed response', async () => {
    const service = TestBed.inject(UsageService);
    const promise = service.loadAggregates({ from: '2026-12-01', to: '2026-12-23' });
    const req = http.expectOne(`${baseUrl}/usage/aggregates?from=2026-12-01&to=2026-12-23`);
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush(AGGREGATES);
    expect(await promise).toEqual(AGGREGATES);
    expect(service.aggregates()).toEqual(AGGREGATES);
  });

  it('loadTransactions() sends pagination params and stores the parsed list', async () => {
    const service = TestBed.inject(UsageService);
    const promise = service.loadTransactions({
      from: '2026-12-01',
      to: '2026-12-23',
      limit: 50,
      offset: 50,
    });
    const req = http.expectOne(`${baseUrl}/usage?from=2026-12-01&to=2026-12-23&limit=50&offset=50`);
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush(LIST);
    expect(await promise).toEqual(LIST);
    expect(service.list()).toEqual(LIST);
  });

  it('rejects a response that does not match the shared contract', async () => {
    const service = TestBed.inject(UsageService);
    const promise = service.loadAggregates({ from: '2026-12-01', to: '2026-12-23' });
    http
      .expectOne(`${baseUrl}/usage/aggregates?from=2026-12-01&to=2026-12-23`)
      .flush({ totals: { costMicroUsd: 'not-a-number' } });
    await expect(promise).rejects.toThrow();
    expect(service.aggregates()).toBeNull();
  });

  it('exportUrl() encodes the CSV endpoint and range query', () => {
    const service = TestBed.inject(UsageService);
    expect(service.exportUrl({ from: '2026-12-01', to: '2026-12-23' })).toBe(
      `${baseUrl}/usage/export.csv?from=2026-12-01&to=2026-12-23`,
    );
  });

  it('keeps loading true until all concurrent requests finish', async () => {
    const service = TestBed.inject(UsageService);
    const aggregatesPromise = service.loadAggregates({ from: '2026-12-01', to: '2026-12-23' });
    const listPromise = service.loadTransactions({
      from: '2026-12-01',
      to: '2026-12-23',
      limit: 50,
      offset: 0,
    });
    const requests = http.match((req) => req.url.startsWith(`${baseUrl}/usage`));
    expect(requests).toHaveLength(2);
    const aggregatesReq = requests.find((req) => req.request.url.includes('/usage/aggregates'))!;
    const listReq = requests.find((req) => !req.request.url.includes('/usage/aggregates'))!;
    expect(service.loading()).toBe(true);

    aggregatesReq.flush(AGGREGATES);
    await aggregatesPromise;
    expect(service.loading()).toBe(true);

    listReq.flush(LIST);
    await listPromise;
    expect(service.loading()).toBe(false);
  });
});
