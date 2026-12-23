import { INestApplication, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  connectionListResponseSchema,
  connectionResponseSchema,
  syncConnectionResponseSchema,
  type Connection,
} from '@costguard/shared';
import { ConnectionsController } from './connections.controller.js';
import { ConnectionsService } from './connections.service.js';

const USER_ID = '3f7b0a44-7a4f-4b62-9c53-9e6f1c9d2a01';
const CONNECTION_ID = '5f0c2e8a-1b3d-4c5e-9f60-7a8b9c0d1e2f';
const JWT_SECRET = 'test-secret-for-connections-specs-1234567890';

const CONNECTION: Connection = {
  id: CONNECTION_ID,
  provider: 'openrouter',
  label: 'My OpenRouter key',
  lastSnapshotUsageMicroUsd: 12_000_000,
  lastSyncedAt: '2026-12-23T12:00:00.000Z',
  isActive: true,
  createdAt: '2026-12-23T09:00:00.000Z',
};

describe('ConnectionsController (e2e, mocked service)', () => {
  let app: INestApplication;
  let server: Server;
  let jwtService: JwtService;
  let token: string;

  const serviceMock = {
    list: vi.fn(async () => [CONNECTION]),
    create: vi.fn(async () => CONNECTION),
    sync: vi.fn(async () => ({
      connection: CONNECTION,
      synced: true,
      deltaMicroUsd: 2_500_000,
    })),
    remove: vi.fn(async () => undefined),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ConnectionsController],
      providers: [
        { provide: ConnectionsService, useValue: serviceMock },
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
    serviceMock.list = vi.fn(async () => [CONNECTION]);
    serviceMock.create = vi.fn(async () => CONNECTION);
    serviceMock.sync = vi.fn(async () => ({
      connection: CONNECTION,
      synced: true,
      deltaMicroUsd: 2_500_000,
    }));
    serviceMock.remove = vi.fn(async () => undefined);
  });

  afterAll(async () => {
    await app?.close();
  });

  const auth = (req: request.Test) => req.set('Authorization', `Bearer ${token}`);

  it('rejects unauthenticated requests with 401', async () => {
    await request(server).get('/connections').expect(401);
    await request(server)
      .post('/connections')
      .send({ provider: 'openrouter', label: 'x', apiKey: 'k' })
      .expect(401);
  });

  it('GET /connections returns the shared list contract for the token user', async () => {
    const res = await auth(request(server).get('/connections')).expect(200);
    expect(connectionListResponseSchema.parse(res.body)).toEqual({
      connections: [CONNECTION],
    });
    expect(serviceMock.list).toHaveBeenCalledWith(USER_ID);
    expect(JSON.stringify(res.body)).not.toContain('apiKey');
    expect(JSON.stringify(res.body)).not.toContain('encryptedApiKey');
  });

  it('POST /connections validates the body and returns the shared connection contract', async () => {
    const body = {
      provider: 'openrouter',
      label: 'My OpenRouter key',
      apiKey: ['sk', 'or', 'v1', 'controller-spec-key'].join('-'),
    };
    const res = await auth(request(server).post('/connections').send(body)).expect(201);
    expect(connectionResponseSchema.parse(res.body)).toEqual({ connection: CONNECTION });
    expect(serviceMock.create).toHaveBeenCalledWith(USER_ID, body);
    expect(JSON.stringify(res.body)).not.toContain(body.apiKey);
    await auth(request(server).post('/connections').send({ provider: 'openrouter' })).expect(400);
  });

  it('POST /connections/:id/sync returns the sync contract and rejects non-uuid ids', async () => {
    const res = await auth(
      request(server).post(`/connections/${CONNECTION_ID}/sync`),
    ).expect(200);
    expect(syncConnectionResponseSchema.parse(res.body)).toEqual({
      connection: CONNECTION,
      synced: true,
      deltaMicroUsd: 2_500_000,
    });
    expect(serviceMock.sync).toHaveBeenCalledWith(USER_ID, CONNECTION_ID);
    await auth(request(server).post('/connections/not-a-uuid/sync')).expect(400);
  });

  it('maps NotFoundException from the service to 404', async () => {
    serviceMock.sync = vi.fn(async () => {
      throw new NotFoundException('Connection not found');
    });
    await auth(
      request(server).post(`/connections/${CONNECTION_ID}/sync`),
    ).expect(404);
  });

  it('DELETE /connections/:id returns 204', async () => {
    await auth(
      request(server).delete(`/connections/${CONNECTION_ID}`),
    ).expect(204);
    expect(serviceMock.remove).toHaveBeenCalledWith(USER_ID, CONNECTION_ID);
  });
});
