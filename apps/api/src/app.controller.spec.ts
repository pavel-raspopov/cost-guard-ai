import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { REDIS_CLIENT } from './common/redis/redis.constants.js';
import { DB } from './db/db.module.js';

describe('AppController', () => {
  let appController: AppController;
  let execute: ReturnType<typeof vi.fn>;
  let redis: { ping: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    execute = vi.fn(async () => [{ '?column?': 1 }]);
    redis = { ping: vi.fn(async () => 'PONG') };
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: DB, useValue: { execute } },
        { provide: REDIS_CLIENT, useValue: redis },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return service metadata', () => {
      const info = appController.getInfo();
      expect(info.name).toBe('costguard-api');
      expect(info.version).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it('should report healthy when the database answers SELECT 1', async () => {
      const health = await appController.getHealth();
      expect(health.status).toBe('ok');
      expect(health.database).toBe('up');
      expect(health.uptimeSeconds).toBeGreaterThanOrEqual(0);
      expect(execute).toHaveBeenCalledTimes(1);
    });

    it('reports healthy with database and redis up', async () => {
      const health = await appController.getHealth();
      expect(health).toMatchObject({ status: 'ok', database: 'up', redis: 'up' });
    });

    it('returns 503 when the database check fails', async () => {
      execute.mockRejectedValueOnce(new Error('connection refused'));
      await expect(appController.getHealth()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('returns 503 when redis is down even if database is up', async () => {
      redis.ping.mockRejectedValueOnce(new Error('connection refused'));
      await expect(appController.getHealth()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('returns 503 quickly when the database ping hangs past the timeout', async () => {
      vi.useFakeTimers();
      try {
        execute.mockImplementationOnce(() => new Promise(() => undefined));
        const health = appController.getHealth();
        const captured = health.catch((err: unknown) => err);
        await vi.advanceTimersByTimeAsync(2_000);
        const err = await captured;
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        expect((err as ServiceUnavailableException).getResponse()).toMatchObject({
          status: 'error',
          database: 'down',
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('returns 503 quickly when the Redis ping hangs past the timeout', async () => {
      vi.useFakeTimers();
      try {
        redis.ping.mockImplementationOnce(() => new Promise(() => undefined));
        const health = appController.getHealth();
        const captured = health.catch((err: unknown) => err);
        await vi.advanceTimersByTimeAsync(2_000);
        const err = await captured;
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        expect((err as ServiceUnavailableException).getResponse()).toMatchObject({
          status: 'error',
          database: 'up',
          redis: 'down',
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('GET /health responds 503 with status=error when the DB is unavailable', async () => {
      execute.mockRejectedValue(new Error('connection refused'));
      const moduleRef = await Test.createTestingModule({
        controllers: [AppController],
        providers: [
          AppService,
          { provide: DB, useValue: { execute } },
          { provide: REDIS_CLIENT, useValue: redis },
        ],
      }).compile();
      const app = moduleRef.createNestApplication();
      await app.init();
      try {
        const res = await request(app.getHttpServer()).get('/health').expect(503);
        expect(res.body.status).toBe('error');
        expect(res.body.database).toBe('down');
      } finally {
        await app.close();
      }
    });
  });
});
