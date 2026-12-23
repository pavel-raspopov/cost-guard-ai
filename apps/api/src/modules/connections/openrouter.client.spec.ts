import { ConfigService } from '@nestjs/config';
import {
  BadGatewayException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenRouterClient } from './openrouter.client.js';

const TEST_KEY = ['sk', 'or', 'v1', 'test-fixture'].join('-');

function makeClient(overrides: Record<string, unknown> = {}): OpenRouterClient {
  return new OpenRouterClient(
    new ConfigService({
      OPENROUTER_BASE_URL: 'https://openrouter.ai/api/v1',
      ...overrides,
    }),
  );
}

function mockFetchJson(body: unknown, status = 200): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OpenRouterClient.getKeyUsage', () => {
  it('calls GET /key with a Bearer key and parses numeric usage to µUSD', async () => {
    mockFetchJson({ data: { usage: 12.345678, label: 'test' } });
    const result = await makeClient().getKeyUsage(TEST_KEY);
    expect(result.snapshotMicroUsd).toBe(12_345_678);
    expect(result.rawUsage).toBe('12.345678');

    const fetchMock = vi.mocked(fetch);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://openrouter.ai/api/v1/key');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${TEST_KEY}`,
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('accepts a decimal-string usage and a trailing slash in the base URL', async () => {
    mockFetchJson({ data: { usage: '0.5' } });
    const result = await makeClient({
      OPENROUTER_BASE_URL: 'http://127.0.0.1:9999/api/v1/',
    }).getKeyUsage(TEST_KEY);
    expect(result.snapshotMicroUsd).toBe(500_000);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe('http://127.0.0.1:9999/api/v1/key');
  });

  it('maps 401/403 to 422 without echoing the key', async () => {
    mockFetchJson({ error: { code: 401, message: 'No auth credentials found' } }, 401);
    const err = await makeClient().getKeyUsage(TEST_KEY).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect((err as Error).message).toMatch(/rejected the API key/i);
    expect((err as Error).message).not.toContain(TEST_KEY);
  });

  it('maps 429 and 5xx to 502', async () => {
    mockFetchJson({ error: { message: 'rate limited' } }, 429);
    await expect(makeClient().getKeyUsage(TEST_KEY)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    mockFetchJson({ error: { message: 'boom' } }, 500);
    await expect(makeClient().getKeyUsage(TEST_KEY)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('maps network failures and timeouts to 503', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    await expect(makeClient().getKeyUsage(TEST_KEY)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('rejects malformed responses and invalid usage values', async () => {
    mockFetchJson({ data: {} });
    await expect(makeClient().getKeyUsage(TEST_KEY)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    mockFetchJson({ data: { usage: 'not-a-number' } });
    await expect(makeClient().getKeyUsage(TEST_KEY)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });
});
