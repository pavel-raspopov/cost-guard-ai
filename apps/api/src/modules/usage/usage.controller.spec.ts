import { BadRequestException, INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  usageAggregatesResponseSchema,
  usageEntryResponseSchema,
  usageListResponseSchema,
  type UsageAggregatesResponse,
  type UsageEntry,
} from '@costguard/shared';
import { UsageController } from './usage.controller.js';
import { UsageService } from './usage.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const ENTRY_ID = '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f';
const JWT_SECRET = 'test-secret-for-usage-specs-[PHONE]';

const ENTRY: UsageEntry = {
  id: ENTRY_ID,
  connectionId: null,
  provider: 'openai',
  model: 'gpt-4o-mini',
  source: 'manual',
  tokensPrompt: 0,
  tokensCompletion: 0,
  costMicroUsd: 1_250_000,
  occurredAt: '2026-12-23T12:00:00.000Z',
  note: 'manual entry',
  createdAt: '2026-12-23T12:00:00.000Z',
};

const AGGREGATES: UsageAggregatesResponse = {
  range: {
    from: '2026-12-01',
    to: '2026-12-31',
    timezone: 'UTC',
  },
  totals: {
    costMicroUsd: 1_250_000,
    transactions: 1,
    tokensPrompt: 0,
    tokensCompletion: 0,
  },
  byDay: [{ date: '2026-12-23', costMicroUsd: 1_250_000, transactions: 1 }],
  byModel: [
    {
      model: 'gpt-4o-mini',
      provider: 'openai',
      costMicroUsd: 1_250_000,
      transactions: 1,
    },
  ],
  byProvider: [{ provider: 'openai', costMicroUsd: 1_250_000, transactions: 1 }],
};

const CSV_FILENAME = 'costguard-usage-2026-12-01-to-2026-12-31.csv';
const CSV_BODY =
  'occurred_at,provider,model,source,tokens_prompt,tokens_completion,cost_usd,note\r\n' +
  '2026-12-23T12:00:00.000Z,openai,gpt-4o-mini,manual,0,0,1.250000,manual entry\r\n';

describe('UsageController (e2e, mocked service)', () => {
  let app: INestApplication;
  let server: Server;
  let jwtService: JwtService;
  let token: string;

  const serviceMock = {
    list: vi.fn(async () => ({ transactions: [ENTRY], total: 1 })),
    aggregates: vi.fn(async () => AGGREGATES),
    createManual: vi.fn(async () => ENTRY),
    exportCsv: vi.fn(async () => ({ filename: CSV_FILENAME, csv: CSV_BODY })),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [UsageController],
      providers: [
        { provide: UsageService, useValue: serviceMock },
        { provide: JwtService, useValue: new JwtService({ secret: JWT_SECRET }) },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    server = app.getHttpServer() as Server;
    jwtService = app.get(JwtService);
    token = await jwtService.signAsync({ sub: USER_ID, email: null });
  });

  beforeEach(() => {
    serviceMock.list = vi.fn(async () => ({ transactions: [ENTRY], total: 1 }));
    serviceMock.aggregates = vi.fn(async () => AGGREGATES);
    serviceMock.createManual = vi.fn(async () => ENTRY);
    serviceMock.exportCsv = vi.fn(async () => ({
      filename: CSV_FILENAME,
      csv: CSV_BODY,
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  const auth = (req: request.Test) => req.set('Authorization', `Bearer ${token}`);

  it('rejects unauthenticated requests with 401 on all routes', async () => {
    await request(server).get('/usage').expect(401);
    await request(server).get('/usage/aggregates').expect(401);
    await request(server)
      .post('/usage')
      .send({ provider: 'openai', costUsd: '1.000000' })
      .expect(401);
    await request(server).get('/usage/export.csv').expect(401);
  });

  it('GET /usage returns the shared list contract with default pagination', async () => {
    const res = await auth(request(server).get('/usage')).expect(200);
    expect(usageListResponseSchema.parse(res.body)).toEqual({
      transactions: [ENTRY],
      total: 1,
    });
    expect(serviceMock.list).toHaveBeenCalledWith(USER_ID, { limit: 50, offset: 0 });
  });

  it('GET /usage coerces query params and forwards filters', async () => {
    const res = await auth(
      request(server).get(
        '/usage?limit=10&offset=5&provider=openai&from=2026-12-01&to=2026-12-31',
      ),
    ).expect(200);
    expect(usageListResponseSchema.parse(res.body)).toEqual({
      transactions: [ENTRY],
      total: 1,
    });
    expect(serviceMock.list).toHaveBeenCalledWith(USER_ID, {
      limit: 10,
      offset: 5,
      provider: 'openai',
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('GET /usage rejects invalid pagination, inverted ranges, and bad providers', async () => {
    await auth(request(server).get('/usage?limit=500')).expect(400);
    await auth(
      request(server).get('/usage?from=2026-12-31&to=2026-12-01'),
    ).expect(400);
    await auth(request(server).get('/usage?provider=notaprovider')).expect(400);
  });

  it('GET /usage/aggregates returns the shared aggregates contract', async () => {
    const res = await auth(
      request(server).get(
        '/usage/aggregates?from=2026-12-01&to=2026-12-31&provider=openai',
      ),
    ).expect(200);
    expect(usageAggregatesResponseSchema.parse(res.body)).toEqual(AGGREGATES);
    expect(serviceMock.aggregates).toHaveBeenCalledWith(USER_ID, {
      from: '2026-12-01',
      to: '2026-12-31',
      provider: 'openai',
    });
    await auth(request(server).get('/usage/aggregates?provider=notaprovider')).expect(400);
  });

  it('POST /usage validates the body and returns the shared entry contract', async () => {
    const body = {
      provider: 'openai',
      model: 'gpt-4o-mini',
      costUsd: '1.250000',
      occurredAt: '2026-12-23',
      note: 'manual entry',
    };
    const res = await auth(request(server).post('/usage').send(body)).expect(201);
    expect(usageEntryResponseSchema.parse(res.body)).toEqual({ transaction: ENTRY });
    expect(serviceMock.createManual).toHaveBeenCalledWith(USER_ID, {
      ...body,
      source: 'manual',
    });
  });

  it('POST /usage rejects zero or non-numeric cost', async () => {
    await auth(
      request(server).post('/usage').send({ provider: 'openai', costUsd: '0' }),
    ).expect(400);
    await auth(
      request(server).post('/usage').send({ provider: 'openai', costUsd: 'abc' }),
    ).expect(400);
  });

  it('POST /usage forwards non-manual source and maps service BadRequestException to 400', async () => {
    serviceMock.createManual = vi.fn(async () => {
      throw new BadRequestException('Manual entries must use source "manual"');
    });
    await auth(
      request(server)
        .post('/usage')
        .send({ provider: 'openai', costUsd: '1.000000', source: 'api_sync' }),
    ).expect(400);
    expect(serviceMock.createManual).toHaveBeenCalledWith(USER_ID, {
      provider: 'openai',
      costUsd: '1.000000',
      source: 'api_sync',
    });
  });

  it('GET /usage/export.csv returns the CSV attachment', async () => {
    const res = await auth(
      request(server).get('/usage/export.csv?from=2026-12-01&to=2026-12-31'),
    ).expect(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain(
      `attachment; filename="${CSV_FILENAME}"`,
    );
    expect(res.text).toBe(CSV_BODY);
    expect(serviceMock.exportCsv).toHaveBeenCalledWith(USER_ID, {
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('GET /usage/export.csv maps service BadRequestException to 400', async () => {
    serviceMock.exportCsv = vi.fn(async () => {
      throw new BadRequestException('Date range must not exceed 366 days');
    });
    await auth(
      request(server).get('/usage/export.csv?from=2020-01-01&to=2026-12-31'),
    ).expect(400);
  });
});
