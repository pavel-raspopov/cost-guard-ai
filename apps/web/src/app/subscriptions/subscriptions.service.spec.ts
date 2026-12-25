import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Subscription, SubscriptionRollupResponse } from '@costguard/shared';
import { API_BASE_URL } from '../auth/auth.service';
import { SubscriptionsService, sortSubscriptions } from './subscriptions.service';

const BASE_SUB: Subscription = {
  id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
  name: 'Cursor Pro',
  vendor: 'Anysphere',
  category: 'ai_tool',
  priceMicroUsd: 20_000_000,
  monthlyMicroUsd: 20_000_000,
  currency: 'usd',
  billingCycle: 'monthly',
  nextRenewalAt: null,
  isActive: true,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

const SECOND: Subscription = {
  ...BASE_SUB,
  id: '4a8c1b55-8b5e-4c73-ad64-af702d0e3b02',
  name: 'Annual SaaS',
  category: 'saas',
  priceMicroUsd: 120_000_000,
  monthlyMicroUsd: 10_000_000,
  billingCycle: 'yearly',
  createdAt: '2026-12-25T11:00:00.000Z',
};

const ROLLUP: SubscriptionRollupResponse = {
  monthlyTotalMicroUsd: 30_000_000,
  activeCount: 2,
  byCategory: [
    { category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 },
    { category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 },
  ],
};

describe('SubscriptionsService', () => {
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

  it('sortSubscriptions puts active first, then createdAt asc, then id asc', () => {
    const inactiveOld = {
      ...BASE_SUB,
      id: 'a',
      isActive: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const activeLater = {
      ...SECOND,
      id: 'b',
      isActive: true,
      createdAt: '2026-12-26T00:00:00.000Z',
    };
    const activeEarly = {
      ...BASE_SUB,
      id: 'c',
      isActive: true,
      createdAt: '2026-12-25T00:00:00.000Z',
    };
    expect(sortSubscriptions([inactiveOld, activeLater, activeEarly]).map((s) => s.id)).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  it('load() fetches list + rollup with credentials, parses both and stores them', async () => {
    const service = TestBed.inject(SubscriptionsService);
    const promise = service.load();
    const listReq = http.expectOne(`${baseUrl}/subscriptions`);
    const rollupReq = http.expectOne(`${baseUrl}/subscriptions/rollup`);
    expect(listReq.request.method).toBe('GET');
    expect(rollupReq.request.method).toBe('GET');
    expect(listReq.request.withCredentials).toBe(true);
    expect(rollupReq.request.withCredentials).toBe(true);
    expect(service.loading()).toBe(true);
    listReq.flush({ subscriptions: [BASE_SUB, SECOND] });
    rollupReq.flush(ROLLUP);
    await promise;
    expect(service.subscriptions()).toEqual([BASE_SUB, SECOND]);
    expect(service.rollup()).toEqual(ROLLUP);
    expect(service.loading()).toBe(false);
  });

  it('load() rejects contract drift and keeps previous state', async () => {
    const service = TestBed.inject(SubscriptionsService);
    const promise = service.load();
    http.expectOne(`${baseUrl}/subscriptions`).flush({ subscriptions: [{ id: 'bad' }] });
    http.expectOne(`${baseUrl}/subscriptions/rollup`).flush(ROLLUP);
    await expect(promise).rejects.toThrow();
    expect(service.subscriptions()).toEqual([]);
    expect(service.rollup()).toBeNull();
    expect(service.loading()).toBe(false);
  });

  it('create() posts the validated body, inserts sorted and refreshes rollup', async () => {
    const service = TestBed.inject(SubscriptionsService);
    const promise = service.create({
      name: 'Cursor Pro',
      vendor: 'Anysphere',
      category: 'ai_tool',
      priceUsd: '20.00',
      currency: 'usd',
      billingCycle: 'monthly',
      isActive: true,
    });
    const post = http.expectOne(`${baseUrl}/subscriptions`);
    expect(post.request.method).toBe('POST');
    expect(post.request.withCredentials).toBe(true);
    expect(post.request.body).toMatchObject({
      name: 'Cursor Pro',
      priceUsd: '20.00',
      billingCycle: 'monthly',
    });
    post.flush({ subscription: BASE_SUB });
    await settle();
    const rollupReq = http.expectOne(`${baseUrl}/subscriptions/rollup`);
    rollupReq.flush({
      monthlyTotalMicroUsd: 20_000_000,
      activeCount: 1,
      byCategory: [{ category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 }],
    });
    const created = await promise;
    expect(created).toEqual(BASE_SUB);
    expect(service.subscriptions()).toEqual([BASE_SUB]);
    expect(service.rollup()).toEqual({
      monthlyTotalMicroUsd: 20_000_000,
      activeCount: 1,
      byCategory: [{ category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 }],
    });
  });

  it('update() patches /:id, replaces + re-sorts and refreshes rollup', async () => {
    const service = TestBed.inject(SubscriptionsService);
    const loadPromise = service.load();
    http.expectOne(`${baseUrl}/subscriptions`).flush({ subscriptions: [BASE_SUB, SECOND] });
    http.expectOne(`${baseUrl}/subscriptions/rollup`).flush(ROLLUP);
    await loadPromise;

    const updated = {
      ...BASE_SUB,
      name: 'Renamed Cursor',
      priceMicroUsd: 25_000_000,
      monthlyMicroUsd: 25_000_000,
    };
    const promise = service.update(BASE_SUB.id, { name: 'Renamed Cursor', priceUsd: '25.00' });
    const req = http.expectOne(`${baseUrl}/subscriptions/${BASE_SUB.id}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({ name: 'Renamed Cursor', priceUsd: '25.00' });
    req.flush({ subscription: updated });
    await settle();
    http.expectOne(`${baseUrl}/subscriptions/rollup`).flush({
      ...ROLLUP,
      monthlyTotalMicroUsd: 35_000_000,
      byCategory: [
        { category: 'ai_tool', count: 1, monthlyMicroUsd: 25_000_000 },
        { category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 },
      ],
    });
    expect(await promise).toEqual(updated);
    expect(service.subscriptions()).toEqual([updated, SECOND]);
    expect(service.rollup()?.monthlyTotalMicroUsd).toBe(35_000_000);
  });

  it('remove() deletes /:id, removes locally and refreshes rollup', async () => {
    const service = TestBed.inject(SubscriptionsService);
    const loadPromise = service.load();
    http.expectOne(`${baseUrl}/subscriptions`).flush({ subscriptions: [BASE_SUB, SECOND] });
    http.expectOne(`${baseUrl}/subscriptions/rollup`).flush(ROLLUP);
    await loadPromise;

    const promise = service.remove(BASE_SUB.id);
    const req = http.expectOne(`${baseUrl}/subscriptions/${BASE_SUB.id}`);
    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http.expectOne(`${baseUrl}/subscriptions/rollup`).flush({
      monthlyTotalMicroUsd: 10_000_000,
      activeCount: 1,
      byCategory: [{ category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 }],
    });
    await promise;
    expect(service.subscriptions()).toEqual([SECOND]);
    expect(service.rollup()?.monthlyTotalMicroUsd).toBe(10_000_000);
  });

  it('create() resolves with a locally derived rollup when the rollup refresh fails', async () => {
    const service = TestBed.inject(SubscriptionsService);
    const promise = service.create({
      name: 'Cursor Pro',
      vendor: 'Anysphere',
      category: 'ai_tool',
      priceUsd: '20.00',
      currency: 'usd',
      billingCycle: 'monthly',
      isActive: true,
    });
    http.expectOne(`${baseUrl}/subscriptions`).flush({ subscription: BASE_SUB });
    await settle();
    http
      .expectOne(`${baseUrl}/subscriptions/rollup`)
      .flush({ error: { message: 'boom' } }, { status: 500, statusText: 'Server Error' });
    expect(await promise).toEqual(BASE_SUB);
    expect(service.subscriptions()).toEqual([BASE_SUB]);
    expect(service.rollup()).toEqual({
      monthlyTotalMicroUsd: 20_000_000,
      activeCount: 1,
      byCategory: [{ category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 }],
    });
  });

  it('remove() resolves with a locally derived rollup when the rollup refresh fails', async () => {
    const service = TestBed.inject(SubscriptionsService);
    const loadPromise = service.load();
    http.expectOne(`${baseUrl}/subscriptions`).flush({ subscriptions: [BASE_SUB, SECOND] });
    http.expectOne(`${baseUrl}/subscriptions/rollup`).flush(ROLLUP);
    await loadPromise;

    const promise = service.remove(BASE_SUB.id);
    const req = http.expectOne(`${baseUrl}/subscriptions/${BASE_SUB.id}`);
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http
      .expectOne(`${baseUrl}/subscriptions/rollup`)
      .flush({ error: { message: 'boom' } }, { status: 500, statusText: 'Server Error' });
    await expect(promise).resolves.toBeUndefined();
    expect(service.subscriptions()).toEqual([SECOND]);
    expect(service.rollup()).toEqual({
      monthlyTotalMicroUsd: 10_000_000,
      activeCount: 1,
      byCategory: [{ category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 }],
    });
  });

  it('update() resolves with a locally derived rollup when the rollup refresh fails', async () => {
    const service = TestBed.inject(SubscriptionsService);
    const loadPromise = service.load();
    http.expectOne(`${baseUrl}/subscriptions`).flush({ subscriptions: [BASE_SUB, SECOND] });
    http.expectOne(`${baseUrl}/subscriptions/rollup`).flush(ROLLUP);
    await loadPromise;

    const updated = { ...BASE_SUB, isActive: false };
    const promise = service.update(BASE_SUB.id, { isActive: false });
    const req = http.expectOne(`${baseUrl}/subscriptions/${BASE_SUB.id}`);
    req.flush({ subscription: updated });
    await settle();
    http
      .expectOne(`${baseUrl}/subscriptions/rollup`)
      .flush({ error: { message: 'boom' } }, { status: 500, statusText: 'Server Error' });
    expect(await promise).toEqual(updated);
    expect(service.rollup()).toEqual({
      monthlyTotalMicroUsd: 10_000_000,
      activeCount: 1,
      byCategory: [{ category: 'saas', count: 1, monthlyMicroUsd: 10_000_000 }],
    });
  });

  it('create() rejects an invalid patch/input before any HTTP call', async () => {
    const service = TestBed.inject(SubscriptionsService);
    await expect(
      service.create({
        name: 'Zero',
        category: 'ai_tool',
        priceUsd: '0',
        currency: 'usd',
        billingCycle: 'monthly',
        isActive: true,
      }),
    ).rejects.toThrow();
    http.expectNone(`${baseUrl}/subscriptions`);
  });
});
