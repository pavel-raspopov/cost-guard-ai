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

describe('AuthController (e2e, mocked service)', () => {
  let app: INestApplication;
  let server: Server;
  let jwtService: JwtService;

  const authServiceMock: {
    register: ReturnType<typeof vi.fn>;
    validateUser: ReturnType<typeof vi.fn>;
    signSession: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn<() => Promise<AuthSessionUser | null>>>;
  } = {
    register: vi.fn(async () => SESSION_USER),
    validateUser: vi.fn(async () => SESSION_USER),
    signSession: vi.fn(async () => 'signed-token-value'),
    findById: vi.fn(async (): Promise<AuthSessionUser | null> => SESSION_USER),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authServiceMock },
        {
          provide: JwtService,
          useValue: new JwtService({ secret: 'test-secret-for-specs' }),
        },
        {
          provide: ConfigService,
          useValue: new ConfigService({ JWT_EXPIRES_IN: '7d' }),
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    server = app.getHttpServer();
    jwtService = app.get(JwtService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('POST /auth/register sets an httpOnly session cookie and returns the user', async () => {
    const res = await request(server)
      .post('/auth/register')
      .send({ email: EMAIL, password: 'longenough1' })
      .expect(201);
    expect(res.body.user.email).toBe(EMAIL);
    expect(res.body.token).toBe('signed-token-value');
    const cookie = res.headers['set-cookie'][0] as string;
    expect(cookie).toContain('cg_token=signed-token-value');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie.toLowerCase()).toContain('samesite=lax');
  });

  it('POST /auth/register rejects an invalid payload with 400', async () => {
    await request(server)
      .post('/auth/register')
      .send({ email: 'nope', password: 'x' })
      .expect(400);
  });

  it('POST /auth/login returns 401 on bad credentials', async () => {
    authServiceMock.validateUser.mockRejectedValueOnce(
      new UnauthorizedException('Invalid email or password'),
    );
    await request(server)
      .post('/auth/login')
      .send({ email: EMAIL, password: 'wrong' })
      .expect(401);
  });

  it('POST /auth/login sets the session cookie on success', async () => {
    const res = await request(server)
      .post('/auth/login')
      .send({ email: EMAIL, password: 'longenough1' })
      .expect(200);
    expect(res.headers['set-cookie'][0]).toContain('cg_token=');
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
    authServiceMock.findById.mockResolvedValueOnce(null);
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
});
