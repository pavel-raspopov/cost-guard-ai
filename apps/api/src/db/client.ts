import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

// Dev convenience: load the repo-root `.env` (config scripts run from apps/api,
// so relative .env resolution would miss it). Exercises nothing in CI/prod
// where the env is provided by the platform.
try {
  process.loadEnvFile(
    fileURLToPath(new URL('../../../../.env', import.meta.url)),
  );
} catch {
  /* no local .env — rely on ambient environment variables */
}

/** Shared DB client. DATABASE_URL is required (see .env.example). */
export const connection = postgres(process.env.DATABASE_URL!, {
  max: 10,
  idle_timeout: 20,
});

export const db = drizzle(connection, { schema });
export type Db = typeof db;
