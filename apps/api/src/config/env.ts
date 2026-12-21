import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';

/**
 * Environment contract for the API. Validated once at bootstrap by
 * `ConfigModule.forRoot({ validate: validateEnv })` — startup fails fast with
 * a clear list of missing/invalid variables (see `.env.example`).
 */

const envInt = (fallback: number) =>
  z.preprocess(
    (value) => (value === undefined || value === '' ? undefined : value),
    z.coerce.number().int().positive().default(fallback),
  );

const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().url().optional(),
);

const registrationEnabledSchema = z
  .preprocess(
    (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
    z
      .string()
      .optional()
      .refine(
        (value) =>
          value === undefined || ['', 'true', 'false', '1', '0'].includes(value),
        { message: 'REGISTRATION_ENABLED must be true or false' },
      ),
  );

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: envInt(3000),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must be a postgres:// connection string'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters')
    .refine(
      (value) => !value.trim().toLowerCase().startsWith('change-me'),
      'JWT_SECRET must not use the change-me placeholder from .env.example',
    ),
  JWT_EXPIRES_IN: z.string().min(1).default('7d'),
  PUBLIC_WEB_URL: z.string().url('PUBLIC_WEB_URL must be a valid URL'),
  TRUST_PROXY: optionalString,
  REGISTRATION_ENABLED: registrationEnabledSchema,
  TELEGRAM_BOT_TOKEN: z
    .string()
    .trim()
    .min(1, 'TELEGRAM_BOT_TOKEN is required (create a bot via @BotFather)'),

  // Optional until Phase 2 (05 Connections) / bot bot webhook setup.
  OPENROUTER_BASE_URL: optionalUrl,
  OPENROUTER_API_KEY: optionalString,
  TELEGRAM_BOT_USERNAME: optionalString,
  TELEGRAM_WEBHOOK_SECRET: optionalString,
  PUBLIC_API_URL: optionalUrl,
  USAGE_SYNC_CRON: optionalString,
  BUDGET_CHECK_CRON: optionalString,

  // Swagger /docs: public in dev/test; disabled in production unless both set.
  SWAGGER_USER: optionalString,
  SWAGGER_PASSWORD: optionalString,

  // Rate limiting (in-memory per-IP counters).
  RATE_LIMIT_TTL_MS: envInt(60_000),
  RATE_LIMIT_GLOBAL_MAX: envInt(120),
  RATE_LIMIT_LOGIN_MAX: envInt(5),
  RATE_LIMIT_REGISTER_MAX: envInt(10),
  RATE_LIMIT_TELEGRAM_AUTH_MAX: envInt(10),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validate raw environment variables. Throws a single Error listing every
 * invalid/missing variable so deployment misconfiguration is obvious.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues.map(
      (issue) => ` - ${issue.path.join('.') || '(env)'}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${details.join('\n')}`);
  }
  return result.data;
}

/** True when the API runs in production mode. */
export function isProductionConfig(config: ConfigService): boolean {
  return config.get<string>('NODE_ENV') === 'production';
}

/**
 * Public self-registration gate: defaults to enabled in dev/test and disabled
 * in production unless REGISTRATION_ENABLED=true is set explicitly.
 */
export function isRegistrationEnabled(config: ConfigService): boolean {
  const raw = (config.get<string>('REGISTRATION_ENABLED') ?? '').trim().toLowerCase();
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return config.get<string>('NODE_ENV') !== 'production';
}

export type TrustProxySetting = boolean | number | string;

/**
 * Express `trust proxy` setting from TRUST_PROXY.
 * Unset → 1 hop in production (Caddy), false in dev. Numeric values are hop
 * counts; `true` is treated as one hop (never trust everything implicitly);
 * anything else is passed through as an Express IP/subnet list.
 */
export function parseTrustProxy(
  raw: string | undefined,
  nodeEnv: string | undefined,
): TrustProxySetting {
  const value = raw?.trim().toLowerCase();
  if (!value) return nodeEnv === 'production' ? 1 : false;
  if (value === 'true') return 1;
  if (value === 'false') return false;
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    return hops === 0 ? false : hops;
  }
  return raw!.trim();
}
