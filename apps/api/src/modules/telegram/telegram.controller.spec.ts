import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sign } from '@telegram-apps/init-data-node';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { TelegramController } from './telegram.controller.js';
import { TelegramService } from './telegram.service.js';
import { AuthService } from '../auth/auth.service.js';

const BOT_TOKEN = '123456:ABC-DEF-controller-spec-token';
const SESSION_USER = {
  id: '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f',
  email: null,
  currency: 'usd',
  timezone: 'UTC',
};

function signedInitData(): string {
  return sign({ user: { id: 987_654_321, first_name: 'Dev' } }, BOT_TOKEN, new Date());
}

describe('TelegramController (e2e, mocked service)', () => {
  let app: INestApplication;
  let server: Server;

  const telegramServiceMock = {
    authenticate: vi.fn(async () => SESSION_USER),
  };
  const authServiceMock = {
    signSession: vi.fn(async () => 'signed-token-value'),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TelegramController],
      providers: [
        { provide: TelegramService, useValue: telegramServiceMock },
        { provide: AuthService, useValue: authServiceMock },
        {
          provide: ConfigService,
          useValue: new ConfigService({ JWT_EXPIRES_IN: '7d' }),
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('POST /telegram/auth validates initData, sets the session cookie, and returns the user', async () => {
    const initData = signedInitData();
    const res = await request(server)
      .post('/telegram/auth')
      .send({ initData })
      .expect(200);
    expect(telegramServiceMock.authenticate).toHaveBeenCalledWith(initData);
    expect(res.body.user).toEqual(SESSION_USER);
    expect(res.body.token).toBe('signed-token-value');
    const cookie = res.headers['set-cookie'][0] as string;
    expect(cookie).toContain('cg_token=signed-token-value');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie.toLowerCase()).toContain('samesite=lax');
  });

  it('POST /telegram/auth rejects a payload without initData with 400', async () => {
    await request(server).post('/telegram/auth').send({}).expect(400);
  });

  it('POST /telegram/auth maps invalid initData to 401', async () => {
    telegramServiceMock.authenticate = vi.fn(
      async () => {
        throw new UnauthorizedException('Invalid or expired Telegram initData');
      },
    ) as never;
    await request(server)
      .post('/telegram/auth')
      .send({ initData: signedInitData() })
      .expect(401);
  });
});
