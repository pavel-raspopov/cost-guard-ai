import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return service metadata', () => {
      const info = appController.getInfo();
      expect(info.name).toBe('costguard-api');
      expect(info.version).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it('should report healthy', () => {
      const health = appController.getHealth();
      expect(health.status).toBe('ok');
      expect(health.uptimeSeconds).toBeGreaterThanOrEqual(0);
    });
  });
});
