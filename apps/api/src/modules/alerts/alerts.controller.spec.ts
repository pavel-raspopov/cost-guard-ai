import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import request from 'supertest';
import { alertListResponseSchema, type AlertEvent } from '@costguard/shared';
import { AlertsController } from './alerts.controller.js';
import { AlertsService } from './alerts.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const ALERT_ID = '4e8c1b55-8b5f-4c73-ad64-af702dae3b12';
const BUDGET_ID = '6a1d3f9b-2c4e-4d6f-8a70-9b1c2d3e4f50';
const JWT_SECRET = 'test-secret-for-alerts-specs-[PHONE]';

const ALERT: AlertEvent = {
  id: ALERT_ID,
  budgetId: BUDGET_ID,
  budgetName: 'Total monthly',
  thresholdPct: 80,
  periodKey: '2026-12',
  message: 'Total monthly reached 80% of its limit',
  deliveredAt: '2026-12-25T10:00:00.000Z',
  createdAt: '2026-12-25T10:00:00.000Z',
};

describe('AlertsController (e2e, mocked service)', () => {
  let app: INestApplication;
  let server: Server;
  let jwtService: JwtService;
  let token: string;

  const serviceMock = {
    list: vi.fn(async () => [ALERT]),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AlertsController],
      providers: [
        { provide: AlertsService, useValue: serviceMock },
        {
          provide: JwtService,
          useValue: new JwtService({ secret: JWT_SECRET }),
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    server = app.getHttpServer() as Server;
    jwtService = app.get(JwtService);
    token = await jwtService.signAsync({ sub: USER_ID, email: null });
  });

  beforeEach(() => {
    serviceMock.list = vi.fn(async () => [ALERT]);
  });

  afterAll(async () => {
    await app?.close();
  });

  const auth = (req: request.Test) =>
    req.set('Authorization', `Bearer ${token}`);

  it('rejects unauthenticated GET /alerts with 401', async () => {
    await request(server).get('/alerts').expect(401);
    expect(serviceMock.list).not.toHaveBeenCalled();
  });

  it('GET /alerts returns the shared contract scoped to the user with default limit 50', async () => {
    const res = await auth(request(server).get('/alerts')).expect(200);
    expect(alertListResponseSchema.parse(res.body)).toEqual({
      alerts: [ALERT],
    });
    expect(serviceMock.list).toHaveBeenCalledWith(USER_ID, 50);
    expect(serviceMock.list).toHaveBeenCalledTimes(1);
  });

  it('GET /alerts?limit=10 forwards the coerced limit', async () => {
    const res = await auth(request(server).get('/alerts?limit=10')).expect(200);
    expect(alertListResponseSchema.parse(res.body)).toEqual({
      alerts: [ALERT],
    });
    expect(serviceMock.list).toHaveBeenCalledWith(USER_ID, 10);
  });

  it('GET /alerts rejects invalid limits with 400 without calling the service', async () => {
    for (const limit of ['0', '201', 'abc', '1.5']) {
      await auth(request(server).get(`/alerts?limit=${limit}`)).expect(400);
    }
    expect(serviceMock.list).not.toHaveBeenCalled();
  });

  it('GET /alerts returns an empty list contract', async () => {
    serviceMock.list = vi.fn(async () => []);
    const res = await auth(request(server).get('/alerts')).expect(200);
    expect(alertListResponseSchema.parse(res.body)).toEqual({ alerts: [] });
    expect(res.body).toEqual({ alerts: [] });
  });
});
