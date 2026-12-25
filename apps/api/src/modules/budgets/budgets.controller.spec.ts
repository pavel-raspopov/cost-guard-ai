import {
  BadRequestException,
  INestApplication,
  NotFoundException,
} from '@nestjs/common';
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
import {
  budgetListResponseSchema,
  budgetResponseSchema,
  budgetStatusListResponseSchema,
  type Budget,
  type BudgetStatusListResponse,
} from '@costguard/shared';
import { BudgetsController } from './budgets.controller.js';
import { BudgetsService } from './budgets.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const BUDGET_ID = '6a1d3f9b-2c4e-4d6f-8a70-9b1c2d3e4f50';
const SECOND_BUDGET_ID = '7b2e4a0c-3d5f-4e7a-9b81-0c2d3e4f5a61';
const THIRD_BUDGET_ID = '8c3f5b1d-4e6a-4f8b-ac92-1d3e4f5a6b72';
const MISSING_ID = '9d4a6c2e-5f7b-4a9c-bda3-2e4f5a6b7c83';
const JWT_SECRET = 'test-secret-for-budgets-specs-[PHONE]';

const BUDGET: Budget = {
  id: BUDGET_ID,
  name: 'Total monthly',
  scope: 'total',
  scopeRef: null,
  period: 'monthly',
  limitMicroUsd: 100_000_000,
  thresholds: [50, 80, 100],
  isActive: true,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

const PROVIDER_BUDGET: Budget = {
  id: SECOND_BUDGET_ID,
  name: 'OpenRouter weekly',
  scope: 'provider',
  scopeRef: 'openrouter',
  period: 'weekly',
  limitMicroUsd: 10_000_000,
  thresholds: [50, 80],
  isActive: true,
  createdAt: '2026-12-25T10:05:00.000Z',
  updatedAt: '2026-12-25T10:05:00.000Z',
};

const CATEGORY_BUDGET: Budget = {
  id: THIRD_BUDGET_ID,
  name: 'AI tools monthly',
  scope: 'category',
  scopeRef: 'ai_tool',
  period: 'monthly',
  limitMicroUsd: 30_000_000,
  thresholds: [50, 80, 100],
  isActive: false,
  createdAt: '2026-12-25T10:10:00.000Z',
  updatedAt: '2026-12-25T10:10:00.000Z',
};

const STATUS: BudgetStatusListResponse = {
  timezone: 'Pacific/Auckland',
  generatedAt: '2026-12-25T10:00:00.000Z',
  budgets: [
    {
      budget: BUDGET,
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      spentMicroUsd: 120_000_000,
      remainingMicroUsd: -20_000_000,
      pctUsed: 120,
      thresholdsCrossed: [50, 80, 100],
      nextThresholdPct: null,
      status: 'over',
    },
    {
      budget: PROVIDER_BUDGET,
      periodKey: '2026-W52',
      periodStart: '2026-12-21',
      periodEnd: '2026-12-27',
      spentMicroUsd: 9_000_000,
      remainingMicroUsd: 1_000_000,
      pctUsed: 90,
      thresholdsCrossed: [50, 80],
      nextThresholdPct: 100,
      status: 'warning',
    },
    {
      budget: CATEGORY_BUDGET,
      periodKey: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      spentMicroUsd: 10_000_000,
      remainingMicroUsd: 20_000_000,
      pctUsed: 33.33,
      thresholdsCrossed: [],
      nextThresholdPct: 50,
      status: 'ok',
    },
  ],
};

const VALID_CREATE = {
  name: 'Total monthly',
  scope: 'total',
  period: 'monthly',
  limitUsd: '100.00',
};

describe('BudgetsController (e2e, mocked service)', () => {
  let app: INestApplication;
  let server: Server;
  let jwtService: JwtService;
  let token: string;

  const serviceMock = {
    list: vi.fn(async () => [BUDGET]),
    status: vi.fn(async () => STATUS),
    get: vi.fn(async () => BUDGET),
    create: vi.fn(async () => BUDGET),
    update: vi.fn(async () => BUDGET),
    remove: vi.fn(async () => undefined),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [BudgetsController],
      providers: [
        { provide: BudgetsService, useValue: serviceMock },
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
    serviceMock.list = vi.fn(async () => [BUDGET]);
    serviceMock.status = vi.fn(async () => STATUS);
    serviceMock.get = vi.fn(async () => BUDGET);
    serviceMock.create = vi.fn(async () => BUDGET);
    serviceMock.update = vi.fn(async () => BUDGET);
    serviceMock.remove = vi.fn(async () => undefined);
  });

  afterAll(async () => {
    await app?.close();
  });

  const auth = (req: request.Test) =>
    req.set('Authorization', `Bearer ${token}`);

  it('rejects unauthenticated requests with 401 on all 6 routes', async () => {
    await request(server).get('/budgets').expect(401);
    await request(server).get('/budgets/status').expect(401);
    await request(server).get(`/budgets/${BUDGET_ID}`).expect(401);
    await request(server).post('/budgets').send(VALID_CREATE).expect(401);
    await request(server)
      .patch(`/budgets/${BUDGET_ID}`)
      .send({ isActive: false })
      .expect(401);
    await request(server).delete(`/budgets/${BUDGET_ID}`).expect(401);
  });

  it('GET /budgets returns the shared list contract scoped to the user', async () => {
    const res = await auth(request(server).get('/budgets')).expect(200);
    expect(budgetListResponseSchema.parse(res.body)).toEqual({
      budgets: [BUDGET],
    });
    expect(serviceMock.list).toHaveBeenCalledWith(USER_ID);
    expect(serviceMock.list).toHaveBeenCalledTimes(1);
  });

  it('GET /budgets/status returns the shared status contract and is not shadowed by :id', async () => {
    const res = await auth(request(server).get('/budgets/status')).expect(200);
    expect(budgetStatusListResponseSchema.parse(res.body)).toEqual(STATUS);
    expect(serviceMock.status).toHaveBeenCalledWith(USER_ID);
    expect(serviceMock.get).not.toHaveBeenCalled();
  });

  it('GET /budgets/:id returns the parsed envelope; invalid UUID 400; missing 404', async () => {
    const res = await auth(request(server).get(`/budgets/${BUDGET_ID}`)).expect(
      200,
    );
    expect(budgetResponseSchema.parse(res.body)).toEqual({ budget: BUDGET });
    expect(serviceMock.get).toHaveBeenCalledWith(USER_ID, BUDGET_ID);

    await auth(request(server).get('/budgets/not-a-uuid')).expect(400);

    serviceMock.get = vi.fn(async () => {
      throw new NotFoundException('Budget not found');
    });
    await auth(request(server).get(`/budgets/${MISSING_ID}`)).expect(404);
  });

  it('POST /budgets validates, forwards parsed defaults/trim/sorted thresholds, and returns 201 contract', async () => {
    const res = await auth(
      request(server)
        .post('/budgets')
        .send({ ...VALID_CREATE, name: '  Total monthly  ' }),
    ).expect(201);
    expect(budgetResponseSchema.parse(res.body)).toEqual({ budget: BUDGET });
    expect(serviceMock.create).toHaveBeenCalledWith(USER_ID, {
      name: 'Total monthly',
      scope: 'total',
      period: 'monthly',
      limitUsd: '100.00',
      thresholds: [50, 80, 100],
      isActive: true,
    });

    await auth(
      request(server)
        .post('/budgets')
        .send({
          name: 'OpenRouter weekly',
          scope: 'provider',
          scopeRef: '  openrouter  ',
          period: 'weekly',
          limitUsd: '10.00',
          thresholds: [100, 50, 75],
        }),
    ).expect(201);
    expect(serviceMock.create).toHaveBeenLastCalledWith(USER_ID, {
      name: 'OpenRouter weekly',
      scope: 'provider',
      scopeRef: 'openrouter',
      period: 'weekly',
      limitUsd: '10.00',
      thresholds: [50, 75, 100],
      isActive: true,
    });
  });

  it('POST /budgets rejects invalid bodies with 400 without calling the service', async () => {
    const invalidBodies = [
      { ...VALID_CREATE, name: undefined },
      { ...VALID_CREATE, scopeRef: 'openrouter' },
      { ...VALID_CREATE, scope: 'provider' },
      { ...VALID_CREATE, scope: 'provider', scopeRef: 'nope' },
      { ...VALID_CREATE, scope: 'category', scopeRef: 'openrouter' },
      { ...VALID_CREATE, limitUsd: '0' },
      { ...VALID_CREATE, thresholds: [] },
      { ...VALID_CREATE, thresholds: [50, 50] },
      { ...VALID_CREATE, thresholds: [0] },
      { ...VALID_CREATE, thresholds: [101] },
      { ...VALID_CREATE, thresholds: [50.5] },
      { ...VALID_CREATE, scope: 'nope' },
      { ...VALID_CREATE, period: 'yearly' },
    ];
    for (const body of invalidBodies) {
      await auth(request(server).post('/budgets').send(body)).expect(400);
    }
    expect(serviceMock.create).not.toHaveBeenCalled();
  });

  it('PATCH /budgets/:id forwards partial bodies and returns the parsed contract', async () => {
    const res = await auth(
      request(server).patch(`/budgets/${BUDGET_ID}`).send({ isActive: false }),
    ).expect(200);
    expect(budgetResponseSchema.parse(res.body)).toEqual({ budget: BUDGET });
    expect(serviceMock.update).toHaveBeenLastCalledWith(USER_ID, BUDGET_ID, {
      isActive: false,
    });

    await auth(
      request(server)
        .patch(`/budgets/${BUDGET_ID}`)
        .send({ thresholds: [80, 50] }),
    ).expect(200);
    expect(serviceMock.update).toHaveBeenLastCalledWith(USER_ID, BUDGET_ID, {
      thresholds: [50, 80],
    });
  });

  it('PATCH /budgets/:id rejects empty/invalid bodies, malformed ids, and maps errors', async () => {
    await auth(request(server).patch(`/budgets/${BUDGET_ID}`).send({})).expect(
      400,
    );
    await auth(
      request(server).patch(`/budgets/${BUDGET_ID}`).send({ limitUsd: '0' }),
    ).expect(400);
    await auth(
      request(server).patch('/budgets/not-a-uuid').send({ isActive: false }),
    ).expect(400);
    expect(serviceMock.update).not.toHaveBeenCalled();

    serviceMock.update = vi.fn(async () => {
      throw new NotFoundException('Budget not found');
    });
    await auth(
      request(server).patch(`/budgets/${MISSING_ID}`).send({ isActive: false }),
    ).expect(404);

    const message = 'scopeRef must be null for a total budget';
    serviceMock.update = vi.fn(async () => {
      throw new BadRequestException(message);
    });
    const res = await auth(
      request(server)
        .patch(`/budgets/${BUDGET_ID}`)
        .send({ scopeRef: 'openai' }),
    ).expect(400);
    expect(res.body.message).toBe(message);
  });

  it('DELETE /budgets/:id returns 204 empty body, 400 malformed id, 404 missing', async () => {
    const res = await auth(
      request(server).delete(`/budgets/${BUDGET_ID}`),
    ).expect(204);
    expect(res.text).toBe('');
    expect(serviceMock.remove).toHaveBeenCalledWith(USER_ID, BUDGET_ID);

    await auth(request(server).delete('/budgets/not-a-uuid')).expect(400);

    serviceMock.remove = vi.fn(async () => {
      throw new NotFoundException('Budget not found');
    });
    await auth(request(server).delete(`/budgets/${MISSING_ID}`)).expect(404);
  });
});
