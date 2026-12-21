import { beforeEach, describe, expect, it, vi } from 'vitest';

const endMock = vi.fn(async () => undefined);

vi.mock('./client.js', () => ({
  connection: { end: endMock },
  db: {},
}));

const { DbShutdownService } = await import('./db.module.js');

describe('DbShutdownService', () => {
  beforeEach(() => endMock.mockClear());

  it('closes the postgres.js connection on application shutdown', async () => {
    const service = new DbShutdownService();
    await service.onApplicationShutdown();
    expect(endMock).toHaveBeenCalledWith({ timeout: 5 });
  });
});
