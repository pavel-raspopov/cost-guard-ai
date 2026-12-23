import { describe, expect, it, vi } from 'vitest';
import { RedisShutdownService } from './redis.module.js';

function makeClient(overrides: {
  status?: string;
  quit?: ReturnType<typeof vi.fn>;
  disconnect?: ReturnType<typeof vi.fn>;
} = {}) {
  return {
    status: overrides.status ?? 'ready',
    quit: overrides.quit ?? vi.fn(async () => 'OK'),
    disconnect: overrides.disconnect ?? vi.fn(),
  };
}

describe('RedisShutdownService', () => {
  it('quits both the app Redis client and the BullMQ connection', async () => {
    const appClient = makeClient();
    const bullmqClient = makeClient();
    const service = new RedisShutdownService(
      appClient as never,
      bullmqClient as never,
    );

    await service.onApplicationShutdown();

    expect(appClient.quit).toHaveBeenCalledTimes(1);
    expect(bullmqClient.quit).toHaveBeenCalledTimes(1);
    expect(appClient.disconnect).not.toHaveBeenCalled();
    expect(bullmqClient.disconnect).not.toHaveBeenCalled();
  });

  it('falls back to disconnect for a failing client and still closes the other', async () => {
    const appClient = makeClient({
      quit: vi.fn(async () => {
        throw new Error('quit failed');
      }),
    });
    const bullmqClient = makeClient();
    const service = new RedisShutdownService(
      appClient as never,
      bullmqClient as never,
    );

    await service.onApplicationShutdown();

    expect(appClient.disconnect).toHaveBeenCalledTimes(1);
    expect(bullmqClient.quit).toHaveBeenCalledTimes(1);
    expect(bullmqClient.disconnect).not.toHaveBeenCalled();
  });

  it('skips clients already in the end state', async () => {
    const appClient = makeClient({ status: 'end' });
    const bullmqClient = makeClient({ status: 'end' });
    const service = new RedisShutdownService(
      appClient as never,
      bullmqClient as never,
    );

    await service.onApplicationShutdown();

    expect(appClient.quit).not.toHaveBeenCalled();
    expect(bullmqClient.quit).not.toHaveBeenCalled();
  });
});
