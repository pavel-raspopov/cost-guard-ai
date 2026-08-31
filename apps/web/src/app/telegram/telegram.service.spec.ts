import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { AuthUser } from '@costguard/shared';
import { API_BASE_URL } from '../auth/auth.service';
import { PREVIEW_USER, TelegramService } from './telegram.service';
import { TELEGRAM_SDK } from './telegram-sdk';

// Deterministic sample initData (query-encoded user + hash + auth_date).
const INIT_DATA = 'user=%7B%22id%22%3A987654321%7D&hash=abc&auth_date=1756000000';

const telegramUser: AuthUser = {
  id: '9f1d2a3b-4c5e-4f60-8a70-9b0c1d2e3f40',
  email: null,
  currency: 'usd',
  timezone: 'UTC',
};

describe('TelegramService', () => {
  // Holder object so individual tests can swap the detect implementation.
  const sdkHolder = { detect: vi.fn() };
  let http: HttpTestingController;
  let authUrl: string;

  beforeEach(() => {
    sdkHolder.detect = vi.fn(async () => null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TELEGRAM_SDK, useValue: sdkHolder },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    authUrl = `${TestBed.inject(API_BASE_URL)}/telegram/auth`;
  });

  afterEach(() => http.verify());

  // bootstrap() awaits the (async) SDK detection before issuing the POST —
  // flush the microtask queue so the request exists before expectOne().
  const flushMicrotasks = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  it('bootstrap() outside Telegram enters preview mode without an HTTP call', async () => {
    const service = TestBed.inject(TelegramService);
    await service.bootstrap();
    expect(sdkHolder.detect).toHaveBeenCalledTimes(1);
    expect(service.previewMode()).toBe(true);
    expect(service.user()).toEqual(PREVIEW_USER);
    expect(service.token()).toBeNull();
    expect(service.status()).toBe('ready');
  });

  it('bootstrap() posts raw initData, parses the session user, and clears preview mode', async () => {
    sdkHolder.detect = vi.fn(async () => INIT_DATA);
    const service = TestBed.inject(TelegramService);
    const promise = service.bootstrap();
    await flushMicrotasks();
    const req = http.expectOne(authUrl);
    expect(req.request.body).toEqual({ initData: INIT_DATA });
    expect(req.request.withCredentials).toBe(true);
    req.flush({ user: telegramUser, token: 'jwt-value' });
    await promise;
    expect(service.user()).toEqual(telegramUser);
    expect(service.previewMode()).toBe(false);
    expect(service.status()).toBe('ready');
    // In-memory Bearer fallback for WebViews that block the session cookie.
    expect(service.token()).toBe('jwt-value');
    expect(service.authHeaders()).toEqual({ Authorization: 'Bearer jwt-value' });
  });

  it('bootstrap() falls back to preview mode when initData auth fails', async () => {
    sdkHolder.detect = vi.fn(async () => INIT_DATA);
    const service = TestBed.inject(TelegramService);
    const promise = service.bootstrap();
    await flushMicrotasks();
    http
      .expectOne(authUrl)
      .flush({ message: 'Invalid or expired Telegram initData' }, { status: 401, statusText: 'Unauthorized' });
    await promise;
    expect(service.previewMode()).toBe(true);
    expect(service.user()).toEqual(PREVIEW_USER);
    // No session → no Bearer fallback headers.
    expect(service.token()).toBeNull();
    expect(service.authHeaders()).toEqual({});
  });
});
