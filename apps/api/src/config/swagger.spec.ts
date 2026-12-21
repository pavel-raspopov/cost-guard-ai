import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  createBasicAuthMiddleware,
  resolveSwaggerAccess,
} from './swagger.js';

describe('resolveSwaggerAccess', () => {
  it('keeps /docs public in dev/test', () => {
    expect(resolveSwaggerAccess('development')).toBe('public');
    expect(resolveSwaggerAccess('test')).toBe('public');
    expect(resolveSwaggerAccess(undefined)).toBe('public');
  });

  it('disables /docs in production when credentials are missing', () => {
    expect(resolveSwaggerAccess('production')).toBe('disabled');
    expect(resolveSwaggerAccess('production', 'user', '')).toBe('disabled');
    expect(resolveSwaggerAccess('production', '', 'pass')).toBe('disabled');
  });

  it('requires basic auth in production when both credentials are set', () => {
    expect(resolveSwaggerAccess('production', 'docs', 'secret')).toBe('basic');
  });
});

describe('createBasicAuthMiddleware', () => {
  function run(authorization: string | undefined) {
    const middleware = createBasicAuthMiddleware('docs', 'secret');
    const headers: Record<string, string> = {};
    const res = {
      setHeader: vi.fn((name: string, value: string) => {
        headers[name] = value;
      }),
      status: vi.fn(() => res),
      json: vi.fn(() => res),
    };
    const req = { headers: { authorization } } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;
    middleware(req, res as unknown as Response, next);
    return { next, res, headers };
  }

  it('rejects a missing or wrong Authorization header with 401 + WWW-Authenticate', () => {
    for (const header of [undefined, 'Basic ' + Buffer.from('docs:wrong').toString('base64')]) {
      const { next, res, headers } = run(header);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(headers['WWW-Authenticate']).toContain('Basic');
    }
  });

  it('accepts valid Basic credentials', () => {
    const valid = 'Basic ' + Buffer.from('docs:secret').toString('base64');
    const { next, res } = run(valid);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});
