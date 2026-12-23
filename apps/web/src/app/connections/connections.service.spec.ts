import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Connection } from '@costguard/shared';
import { API_BASE_URL } from '../auth/auth.service';
import { ConnectionsService } from './connections.service';

const CONNECTION: Connection = {
  id: '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f',
  provider: 'openrouter',
  label: 'My OpenRouter key',
  lastSnapshotUsageMicroUsd: 12_000_000,
  lastSyncedAt: '2026-12-23T12:00:00.000Z',
  isActive: true,
  createdAt: '2026-12-23T09:00:00.000Z',
};

describe('ConnectionsService', () => {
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

  it('load() fetches the list with credentials and stores parsed connections', async () => {
    const service = TestBed.inject(ConnectionsService);
    const promise = service.load();
    const req = http.expectOne(`${baseUrl}/connections`);
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ connections: [CONNECTION] });
    expect(await promise).toEqual([CONNECTION]);
    expect(service.connections()).toEqual([CONNECTION]);
  });

  it('create() posts the validated body and appends the parsed connection', async () => {
    const service = TestBed.inject(ConnectionsService);
    const body = {
      provider: 'openrouter' as const,
      label: 'My OpenRouter key',
      apiKey: 'sk-or-v1-test',
    };
    const promise = service.create(body);
    const req = http.expectOne(`${baseUrl}/connections`);
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(body);
    req.flush({ connection: CONNECTION });
    expect(await promise).toEqual(CONNECTION);
    expect(service.connections()).toEqual([CONNECTION]);
  });

  it('sync() posts to /:id/sync and replaces the connection in state', async () => {
    const service = TestBed.inject(ConnectionsService);
    const loadPromise = service.load();
    http.expectOne(`${baseUrl}/connections`).flush({ connections: [CONNECTION] });
    await loadPromise;

    const updated = { ...CONNECTION, lastSnapshotUsageMicroUsd: 12_500_000 };
    const syncPromise = service.sync(CONNECTION.id);
    const req = http.expectOne(`${baseUrl}/connections/${CONNECTION.id}/sync`);
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ connection: updated, synced: true, deltaMicroUsd: 500_000 });
    const result = await syncPromise;
    expect(result.deltaMicroUsd).toBe(500_000);
    expect(service.connections()).toEqual([updated]);
  });

  it('rejects responses that do not match the shared contract', async () => {
    const service = TestBed.inject(ConnectionsService);
    const promise = service.load();
    http.expectOne(`${baseUrl}/connections`).flush({ connections: [{ id: 'bad' }] });
    await expect(promise).rejects.toThrow();
    expect(service.connections()).toEqual([]);
  });
});
