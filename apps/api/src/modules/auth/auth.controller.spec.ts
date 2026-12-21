import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { AuthSessionUser } from './auth.service.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';

const EMAIL = ['dev', 'example.com'].join('@');
const SESSION_USER = {
  id: '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01',
  email: EMAIL,
  currency: 'usd',
  timezone: 'UTC',
};

function makeAuthServiceMock() {
  return {
    register: vi.fn(async () => SESSION_USER),
    validateUser: vi.fn(async () => SESSION_USER),
    signSession: vi.fn(async () => 'signed-token-value'),
    findById: vi.fn(async (): Promise<AuthSessionUser | null> => SESSION_USER),
  };
}

async function createApp(configValues: Record<string, unknown>) {
  const authService = makeAuthServiceMock();
  const moduleRef = await Test.createTestingModule({
    controllers: [AuthController],
    providers: [
      { provide: AuthService, useValue: authService },
      {
        provide: JwtService,
        useValue: new JwtService({ secret: 'test-secret-for-specs' }),
      },
      { provide: ConfigService, useValue: new ConfigService(configValues) },
    ],
  }).compile();

  const app = moduleRef.createNestApplication();
  await app.init();
  return {
    app,
    server: app.getHttpServer() as Server,
    jwtService: app.get(JwtService),
    authService,
  };
}

describe('AuthController (e2e, mocked service)', () => {
  let app: INestApplication;
  let server: Server;
  let jwtService: JwtService;
  let authService: ReturnType<typeof makeAuthServiceMock>;

  beforeAll(async () => {
    const created = await createApp({ JWT_EXPIRES_IN: '7d' });
    app = created.app;
    server = created.server;
    jwtService = created.jwtService;
    authService = created.authService;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('POST /auth/register sets an httpOnly session cookie and returns only the user (no token)', async () => {
    const res = await request(server)
      .post('/auth/register')
      .send({ email: EMAIL, password: 'longenough1' })
      .expect(201);
    expect(res.body).toEqual({ user: SESSION_USER });
    expect('token' in res.body).toBe(false);
    const cookie = res.headers['set-cookie'][0] as string;
    expect(cookie).toContain('cg_token=signed-token-value');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie.toLowerCase()).toContain('samesite=lax');
    // Dev over localhost HTTP → no Secure flag.
    expect(cookie.toLowerCase()).not.toContain('secure');
  });

  it('POST /auth/register rejects an invalid payload with 400', async () => {
    await request(server)
      .post('/auth/register')
      .send({ email: 'nope', password: 'x' })
      .expect(400);
  });

  it('POST /auth/login returns 401 on bad credentials', async () => {
    authService.validateUser.mockRejectedValueOnce(
      new UnauthorizedException('Invalid email or password'),
    );
    await request(server)
      .post('/auth/login')
      .send({ email: EMAIL, password: 'wrong' })
      .expect(401);
  });

  it('POST /auth/login sets the session cookie on success and omits token from the body', async () => {
    const res = await request(server)
      .post('/auth/login')
      .send({ email: EMAIL, password: 'longenough1' })
      .expect(200);
    expect(res.headers['set-cookie'][0]).toContain('cg_token=');
    expect(res.body).toEqual({ user: SESSION_USER });
    expect('token' in res.body).toBe(false);
  });

  it('GET /auth/me returns 401 without a token', async () => {
    await request(server).get('/auth/me').expect(401);
  });

  it('GET /auth/me returns the full authenticated user with a valid cookie', async () => {
    const token = await jwtService.signAsync({
      sub: SESSION_USER.id,
      email: EMAIL,
    });
    const res = await request(server)
      .get('/auth/me')
      .set('Cookie', `cg_token=${token}`)
      .expect(200);
    // Full shape — the web client zod-parses this on session restore; a
    // payload-only { id, email } body breaks hard-refresh restores.
    expect(res.body).toEqual({
      id: SESSION_USER.id,
      email: EMAIL,
      currency: 'usd',
      timezone: 'UTC',
    });
  });

  it('GET /auth/me returns 401 when the session user no longer exists', async () => {
    authService.findById.mockResolvedValueOnce(null);
    const token = await jwtService.signAsync({
      sub: SESSION_USER.id,
      email: EMAIL,
    });
    await request(server)
      .get('/auth/me')
      .set('Cookie', `cg_token=${token}`)
      .expect(401);
  });

  it('POST /auth/logout clears the session cookie', async () => {
    const res = await request(server).post('/auth/logout').expect(200);
    expect(res.body).toEqual({ ok: true });
    const cookie = res.headers['set-cookie'][0] as string;
    expect(cookie).toContain('cg_token=;');
  });

  describe('registration gate', () => {
    it('disables POST /auth/register by default in production (404)', async () => {
      const prod = await createApp({ NODE_ENV: 'production', JWT_EXPIRES_IN: '7d' });
      try {
        await request(prod.server)
          .post('/auth/register')
          .send({ email: EMAIL, password: 'longenough1' })
          .expect(404);
        expect(prod.authService.register).not.toHaveBeenCalled();
      } finally {
        await prod.app.close();
      }
    });

    it('honours REGISTRATION_ENABLED=false in dev (404)', async () => {
      const appOff = await createApp({ REGISTRATION_ENABLED: 'false' });
      try {
        await request(appOff.server)
          .post('/auth/register')
          .send({ email: EMAIL, password: 'longenough1' })
          .expect(404);
      } finally {
        await appOff.app.close();
      }
    });

    it('allows POST /auth/register in production when REGISTRATION_ENABLED=true', async () => {
      const prod = await createApp({
        NODE_ENV: 'production',
        REGISTRATION_ENABLED: 'true',
      });
      try {
        const res = await request(prod.server)
          .post('/auth/register')
          .send({ email: EMAIL, password: 'longenough1' })
          .expect(201);
        expect(res.body).toEqual({ user: SESSION_USER });
        const cookie = res.headers['set-cookie'][0] as string;
        expect(cookie.toLowerCase()).toContain('secure');
      } finally {
        await prod.app.close();
      }
    });
  });

  describe('production cookie hardening', () => {
    it('marks the session cookie Secure in production and clears with Secure too', async () => {
      const prod = await createApp({ NODE_ENV: 'production', JWT_EXPIRES_IN: '7d' });
      try {
        const login = await request(prod.server)
          .post('/auth/login')
          .send({ email: EMAIL, password: 'longenough1' })
          .expect(200);
        const setCookie = login.headers['set-cookie'][0] as string;
        expect(setCookie.toLowerCase()).toContain('secure');
        expect(setCookie.toLowerCase()).toContain('httponly');

        const logout = await request(prod.server).post('/auth/logout').expect(200);
        const clearCookie = logout.headers['set-cookie'][0] as string;
        expect(clearCookie.toLowerCase()).toContain('secure');
      } finally {
        await prod.app.close();
      }
    });
  });
});
