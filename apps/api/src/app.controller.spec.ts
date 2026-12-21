import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DB } from './db/db.module.js';

describe('AppController', () => {
  let appController: AppController;
  let execute: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    execute = vi.fn(async () => [{ '?column?': 1 }]);
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService, { provide: DB, useValue: { execute } }],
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

    it('returns 503 when the database check fails', async () => {
      execute.mockRejectedValueOnce(new Error('connection refused'));
      await expect(appController.getHealth()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('GET /health responds 503 with status=error when the DB is unavailable', async () => {
      execute.mockRejectedValue(new Error('connection refused'));
      const moduleRef = await Test.createTestingModule({
        controllers: [AppController],
        providers: [AppService, { provide: DB, useValue: { execute } }],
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
