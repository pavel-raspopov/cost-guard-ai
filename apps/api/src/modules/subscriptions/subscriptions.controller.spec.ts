import {
  ConflictException,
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
  subscriptionListResponseSchema,
  subscriptionResponseSchema,
  subscriptionRollupResponseSchema,
  type Subscription,
  type SubscriptionRollupResponse,
} from '@costguard/shared';
import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const SUB_ID = '6a1d3f9b-2c4e-4d6f-8a70-9b1c2d3e4f50';
const MISSING_ID = '8b2e4a0c-3d5f-4e7a-9b81-0c2d3e4f5a61';
const JWT_SECRET = 'test-secret-for-subscriptions-specs-0123456789';

const SUB: Subscription = {
  id: SUB_ID,
  name: 'Cursor Pro',
  vendor: 'Anysphere',
  category: 'ai_tool',
  priceMicroUsd: 20_000_000,
  monthlyMicroUsd: 20_000_000,
  currency: 'usd',
  billingCycle: 'monthly',
  nextRenewalAt: '2027-01-06T12:00:00.000Z',
  isActive: true,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

const ROLLUP: SubscriptionRollupResponse = {
  monthlyTotalMicroUsd: 20_000_000,
  activeCount: 1,
  byCategory: [{ category: 'ai_tool', count: 1, monthlyMicroUsd: 20_000_000 }],
};

describe('SubscriptionsController (e2e, mocked service)', () => {
  let app: INestApplication;
  let server: Server;
  let jwtService: JwtService;
  let token: string;

  const serviceMock = {
    list: vi.fn(async () => [SUB]),
    rollup: vi.fn(async () => ROLLUP),
    get: vi.fn(async () => SUB),
    create: vi.fn(async () => SUB),
    update: vi.fn(async () => SUB),
    remove: vi.fn(async () => undefined),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SubscriptionsController],
      providers: [
        { provide: SubscriptionsService, useValue: serviceMock },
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
    serviceMock.list = vi.fn(async () => [SUB]);
    serviceMock.rollup = vi.fn(async () => ROLLUP);
    serviceMock.get = vi.fn(async () => SUB);
    serviceMock.create = vi.fn(async () => SUB);
    serviceMock.update = vi.fn(async () => SUB);
    serviceMock.remove = vi.fn(async () => undefined);
  });

  afterAll(async () => {
    await app?.close();
  });

  const auth = (req: request.Test) =>
    req.set('Authorization', `Bearer ${token}`);

  it('rejects unauthenticated requests with 401 on all 6 routes', async () => {
    await request(server).get('/subscriptions').expect(401);
    await request(server).get('/subscriptions/rollup').expect(401);
    await request(server).get(`/subscriptions/${SUB_ID}`).expect(401);
    await request(server)
      .post('/subscriptions')
      .send({
        name: 'Cursor Pro',
        category: 'ai_tool',
        priceUsd: '20.00',
        billingCycle: 'monthly',
      })
      .expect(401);
    await request(server)
      .patch(`/subscriptions/${SUB_ID}`)
      .send({ isActive: false })
      .expect(401);
    await request(server).delete(`/subscriptions/${SUB_ID}`).expect(401);
  });

  it('GET /subscriptions returns the shared list contract scoped to the user', async () => {
    const res = await auth(request(server).get('/subscriptions')).expect(200);
    expect(subscriptionListResponseSchema.parse(res.body)).toEqual({
      subscriptions: [SUB],
    });
    expect(serviceMock.list).toHaveBeenCalledWith(USER_ID);
    expect(serviceMock.list).toHaveBeenCalledTimes(1);
  });

  it('GET /subscriptions/rollup returns the shared rollup contract and is not shadowed by :id', async () => {
    const res = await auth(request(server).get('/subscriptions/rollup')).expect(
      200,
    );
    expect(subscriptionRollupResponseSchema.parse(res.body)).toEqual(ROLLUP);
    expect(serviceMock.rollup).toHaveBeenCalledWith(USER_ID);
    expect(serviceMock.get).not.toHaveBeenCalled();
  });

  it('GET /subscriptions/:id returns the shared envelope; invalid UUID 400; missing 404', async () => {
    const res = await auth(
      request(server).get(`/subscriptions/${SUB_ID}`),
    ).expect(200);
    expect(subscriptionResponseSchema.parse(res.body)).toEqual({
      subscription: SUB,
    });
    expect(serviceMock.get).toHaveBeenCalledWith(USER_ID, SUB_ID);

    await auth(request(server).get('/subscriptions/not-a-uuid')).expect(400);

    serviceMock.get = vi.fn(async () => {
      throw new NotFoundException('Subscription not found');
    });
    await auth(request(server).get(`/subscriptions/${MISSING_ID}`)).expect(404);
  });

  it('POST /subscriptions validates, forwards parsed defaults, and returns 201 contract', async () => {
    const body = {
      name: '  Cursor Pro  ',
      vendor: '  Anysphere ',
      category: 'ai_tool',
      priceUsd: '20.00',
      billingCycle: 'monthly',
    };
    const res = await auth(
      request(server).post('/subscriptions').send(body),
    ).expect(201);
    expect(subscriptionResponseSchema.parse(res.body)).toEqual({
      subscription: SUB,
    });
    expect(serviceMock.create).toHaveBeenCalledWith(USER_ID, {
      name: 'Cursor Pro',
      vendor: 'Anysphere',
      category: 'ai_tool',
      priceUsd: '20.00',
      currency: 'usd',
      billingCycle: 'monthly',
      isActive: true,
    });
  });

  it('POST /subscriptions rejects invalid bodies with 400', async () => {
    const base = {
      name: 'Cursor Pro',
      category: 'ai_tool',
      priceUsd: '20.00',
      billingCycle: 'monthly',
    };
    const { name: _missing, ...withoutName } = base;
    await auth(request(server).post('/subscriptions').send(withoutName)).expect(
      400,
    );
    await auth(
      request(server)
        .post('/subscriptions')
        .send({ ...base, priceUsd: '0' }),
    ).expect(400);
    await auth(
      request(server)
        .post('/subscriptions')
        .send({ ...base, category: 'nope' }),
    ).expect(400);
    expect(serviceMock.create).not.toHaveBeenCalled();
  });

  it('POST and PATCH map a duplicate-name ConflictException to 409 with the API message', async () => {
    const message = 'A subscription with this name already exists';
    serviceMock.create = vi.fn(async () => {
      throw new ConflictException(message);
    });
    const postRes = await auth(
      request(server).post('/subscriptions').send({
        name: 'Cursor Pro',
        category: 'ai_tool',
        priceUsd: '20.00',
        billingCycle: 'monthly',
      }),
    ).expect(409);
    expect(postRes.body.message).toBe(message);

    serviceMock.update = vi.fn(async () => {
      throw new ConflictException(message);
    });
    const patchRes = await auth(
      request(server)
        .patch(`/subscriptions/${SUB_ID}`)
        .send({ name: 'Annual SaaS' }),
    ).expect(409);
    expect(patchRes.body.message).toBe(message);
  });

  it('PATCH /subscriptions/:id forwards the partial body and returns the parsed contract', async () => {
    const res = await auth(
      request(server)
        .patch(`/subscriptions/${SUB_ID}`)
        .send({ isActive: false }),
    ).expect(200);
    expect(subscriptionResponseSchema.parse(res.body)).toEqual({
      subscription: SUB,
    });
    expect(serviceMock.update).toHaveBeenCalledWith(USER_ID, SUB_ID, {
      isActive: false,
    });
  });

  it('PATCH /subscriptions/:id rejects empty/invalid bodies and maps NotFound to 404', async () => {
    await auth(
      request(server).patch(`/subscriptions/${SUB_ID}`).send({}),
    ).expect(400);
    await auth(
      request(server).patch(`/subscriptions/${SUB_ID}`).send({ priceUsd: '0' }),
    ).expect(400);
    await auth(
      request(server)
        .patch('/subscriptions/not-a-uuid')
        .send({ isActive: false }),
    ).expect(400);
    expect(serviceMock.update).not.toHaveBeenCalled();

    serviceMock.update = vi.fn(async () => {
      throw new NotFoundException('Subscription not found');
    });
    await auth(
      request(server)
        .patch(`/subscriptions/${MISSING_ID}`)
        .send({ isActive: false }),
    ).expect(404);
  });

  it('DELETE /subscriptions/:id returns 204 empty body, 400 malformed id, 404 missing', async () => {
    const res = await auth(
      request(server).delete(`/subscriptions/${SUB_ID}`),
    ).expect(204);
    expect(res.text).toBe('');
    expect(serviceMock.remove).toHaveBeenCalledWith(USER_ID, SUB_ID);

    await auth(request(server).delete('/subscriptions/not-a-uuid')).expect(400);

    serviceMock.remove = vi.fn(async () => {
      throw new NotFoundException('Subscription not found');
    });
    await auth(request(server).delete(`/subscriptions/${MISSING_ID}`)).expect(
      404,
    );
  });
});
