import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { parseTrustProxy } from './config/env.js';
import { configureSwagger } from './config/swagger.js';

// Dev convenience: load repo-root `.env` before ConfigModule validation runs.
try {
  process.loadEnvFile(fileURLToPath(new URL('../../../.env', import.meta.url)));
} catch {
  /* no local .env — rely on ambient environment variables */
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  app.use(helmet());

  const express = app.getHttpAdapter().getInstance() as {
    set: (setting: string, value: unknown) => void;
  };
  express.set(
    'trust proxy',
    parseTrustProxy(config.get<string>('TRUST_PROXY'), config.get<string>('NODE_ENV')),
  );

  app.enableCors({
    origin: new URL(config.getOrThrow<string>('PUBLIC_WEB_URL')).origin,
    credentials: true,
  });

  const swaggerAccess = configureSwagger(app, config);

  const port = config.get<number>('PORT') ?? 3000;
  await app.listen(port);
  logger.log(
    `API listening on http://localhost:${port}/api/v1 — docs: ${swaggerAccess === 'disabled' ? 'disabled' : `/${'docs'} (${swaggerAccess})`}`,
  );
}
await bootstrap();
