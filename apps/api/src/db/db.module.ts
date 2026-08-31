import { Global, Module } from '@nestjs/common';
import { db } from './client.js';

/** DI token for the shared Drizzle client (see client.ts). */
export const DB = Symbol('DB');

/** Global module exposing the Drizzle client for injection via `@Inject(DB)`. */
@Global()
@Module({
  providers: [{ provide: DB, useValue: db }],
  exports: [DB],
})
export class DbModule {}
