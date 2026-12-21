import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AuthController } from '../../modules/auth/auth.controller.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import { OriginGuard, isAllowedStateChangingRequest } from './origin.guard.js';

const PUBLIC_WEB_URL = 'https://app.costguard.example';
const EMAIL = ['dev', 'example.com'].join('@');
const SESSION_USER = {
  id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
  email: EMAIL,
  currency: 'usd',
  timezone: 'UTC',
};

describe('isAllowedStateChangingRequest', () => {
  const base = {
    method: 'POST',
    publicWebUrl: PUBLIC_WEB_URL,
    requestOrigin: 'https://api.costguard.example',
  };

  it('allows safe methods without origin', () => {
    expect(isAllowedStateChangingRequest({ ...base, method: 'GET' })).toBe(true);
    expect(isAllowedStateChangingRequest({ ...base, method: 'OPTIONS' })).toBe(true);
  });

  it('allows the configured PUBLIC_WEB_URL origin', () => {
    expect(
      isAllowedStateChangingRequest({
        ...base,
        origin: 'https://app.costguard.example',
      }),
    ).toBe(true);
  });

  it('allows the API same-origin (e.g. Swagger UI)', () => {
    expect(
      isAllowedStateChangingRequest({
        ...base,
        origin: 'https://api.costguard.example',
      }),
    ).toBe(true);
  });

  it('rejects a cross-origin request even when authenticated', () => {
    expect(
      isAllowedStateChangingRequest({
        ...base,
        origin: 'https://evil.example',
        authorization: 'Bearer token',
      }),
    ).toBe(false);
  });

  it('falls back to Referer when Origin is absent', () => {
    expect(
      isAllowedStateChangingRequest({
        ...base,
        referer: 'https://app.costguard.example/login?returnUrl=%2Fdashboard',
      }),
    ).toBe(true);
    expect(
      isAllowedStateChangingRequest({
        ...base,
        referer: 'https://evil.example/page',
      }),
    ).toBe(false);
  });

  it('rejects a request with no Origin/Referer unless it carries a Bearer token', () => {
    expect(isAllowedStateChangingRequest({ ...base })).toBe(false);
    expect(
      isAllowedStateChangingRequest({
        ...base,
        authorization: 'Basic dXNlcjpwYXNz',
      }),
    ).toBe(false);
    expect(
      isAllowedStateChangingRequest({
        ...base,
        authorization: 'Bearer abc.def.ghi',
      }),
    ).toBe(true);
  });
});

describe('OriginGuard (e2e)', () => {
  async function createApp() {
    const authService = {
      register: vi.fn(async () => SESSION_USER),
      validateUser: vi.fn(async () => SESSION_USER),
      signSession: vi.fn(async () => 'signed-token-value'),
      findById: vi.fn(async () => SESSION_USER),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: JwtService, useValue: new JwtService({ secret: 'test-secret' }) },
        { provide: ConfigService, useValue: new ConfigService({ PUBLIC_WEB_URL }) },
        { provide: APP_GUARD, useClass: OriginGuard },
      ],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    return { app, server: app.getHttpServer() };
  }

  it('accepts login from PUBLIC_WEB_URL, rejects cross-origin and origin-less requests without Bearer', async () => {
    const { app, server } = await createApp();
    try {
      const body = { email: EMAIL, password: 'longenough1' };
      await request(server)
        .post('/auth/login')
        .set('Origin', PUBLIC_WEB_URL)
        .send(body)
        .expect(200);
      await request(server)
        .post('/auth/login')
        .set('Origin', 'https://evil.example')
        .send(body)
        .expect(403);
      await request(server).post('/auth/login').send(body).expect(403);
      await request(server)
        .post('/auth/login')
        .set('Authorization', 'Bearer abc.def.ghi')
        .send(body)
        .expect(200);
    } finally {
      await app.close();
    }
  });
});
