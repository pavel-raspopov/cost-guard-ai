import {
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../types.js';
import { AUTH_COOKIE, extractToken, JwtAuthGuard } from './jwt-auth.guard.js';

function makeRequest(headers: Record<string, string>): Request {
  return { headers } as unknown as Request;
}

function makeContext(req: Request): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('extractToken', () => {
  it('reads a Bearer authorization header', () => {
    const req = makeRequest({ authorization: 'Bearer abc.def.ghi' });
    expect(extractToken(req)).toBe('abc.def.ghi');
  });

  it('reads the auth cookie', () => {
    const req = makeRequest({ cookie: `other=1; ${AUTH_COOKIE}=tok123` });
    expect(extractToken(req)).toBe('tok123');
  });

  it('returns null without a token', () => {
    expect(extractToken(makeRequest({}))).toBeNull();
    expect(extractToken(makeRequest({ cookie: 'other=1' }))).toBeNull();
    expect(extractToken(makeRequest({ authorization: 'Basic xyz' }))).toBeNull();
  });
});

describe('JwtAuthGuard', () => {
  const validPayload = { sub: 'user-1', email: null };
  const jwtOk = { verifyAsync: async () => validPayload } as unknown as JwtService;
  const jwtBad = {
    verifyAsync: async () => {
      throw new Error('jwt expired');
    },
  } as unknown as JwtService;

  it('throws 401 when no token is present', async () => {
    const guard = new JwtAuthGuard(jwtOk);
    const req = makeRequest({});
    await expect(guard.canActivate(makeContext(req))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('throws 401 when the token is invalid', async () => {
    const guard = new JwtAuthGuard(jwtBad);
    const req = makeRequest({ authorization: 'Bearer bad-token' });
    await expect(guard.canActivate(makeContext(req))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('populates request.user and allows access for a valid token', async () => {
    const guard = new JwtAuthGuard(jwtOk);
    const req = makeRequest({ authorization: 'Bearer good-token' }) as Request & {
      user?: AuthUser;
    };
    await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'user-1', email: null });
  });
});
