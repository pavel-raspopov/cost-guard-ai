import { Global, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { connection, db } from './client.js';

/** DI token for the shared Drizzle client (see client.ts). */
export const DB = Symbol('DB');

/** Closes the postgres.js pool when the Nest app shuts down gracefully. */
@Injectable()
export class DbShutdownService implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await connection.end({ timeout: 5 });
  }
}

/** Global module exposing the Drizzle client for injection via `@Inject(DB)`. */
@Global()
@Module({
  providers: [{ provide: DB, useValue: db }, DbShutdownService],
  exports: [DB],
})
export class DbModule {}
