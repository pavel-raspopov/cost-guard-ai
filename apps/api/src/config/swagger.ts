import { createHash, timingSafeEqual } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';

export type SwaggerAccess = 'public' | 'basic' | 'disabled';

/**
 * /docs policy:
 * - development/test → public
 * - production → disabled unless both SWAGGER_USER and SWAGGER_PASSWORD are
 *   configured, in which case HTTP Basic auth is required.
 */
export function resolveSwaggerAccess(
  nodeEnv: string | undefined,
  user?: string,
  password?: string,
): SwaggerAccess {
  if (nodeEnv !== 'production') return 'public';
  const hasUser = Boolean(user && user.trim());
  const hasPassword = Boolean(password && password.length > 0);
  return hasUser && hasPassword ? 'basic' : 'disabled';
}

function safeEqual(a: string, b: string): boolean {
  const aHash = createHash('sha256').update(a).digest();
  const bHash = createHash('sha256').update(b).digest();
  return timingSafeEqual(aHash, bHash);
}

/** Express middleware enforcing HTTP Basic auth for the Swagger endpoints. */
export function createBasicAuthMiddleware(user: string, password: string) {
  const expected = `${user}:${password}`;
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (header?.startsWith('Basic ')) {
      const supplied = Buffer.from(header.slice('Basic '.length), 'base64').toString(
        'utf8',
      );
      if (safeEqual(supplied, expected)) {
        next();
        return;
      }
    }
    res.setHeader('WWW-Authenticate', 'Basic realm="CostGuard API docs"');
    res.status(401).json({ statusCode: 401, message: 'Authentication required' });
  };
}

/** Register Swagger according to the environment policy. Returns the policy applied. */
export function configureSwagger(app: INestApplication, config: ConfigService): SwaggerAccess {
  const user = config.get<string>('SWAGGER_USER');
  const password = config.get<string>('SWAGGER_PASSWORD');
  const access = resolveSwaggerAccess(
    config.get<string>('NODE_ENV'),
    user,
    password,
  );
  if (access === 'disabled') {
    return access;
  }
  if (access === 'basic') {
    const instance = app.getHttpAdapter().getInstance() as {
      use: (path: string, middleware: unknown) => void;
    };
    const middleware = createBasicAuthMiddleware(user!, password!);
    for (const path of ['/docs', '/docs-json', '/docs-yaml']) {
      instance.use(path, middleware);
    }
  }
  const swaggerConfig = new DocumentBuilder()
    .setTitle('CostGuard AI API')
    .setDescription('AI token & SaaS subscription budget tracker')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);
  return access;
}
