import { ApiBody } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Documents a zod-validated request body in Swagger. Without this the
 * endpoint shows "No parameters" and an empty body in Swagger UI (zod schemas
 * are not introspected by @nestjs/swagger automatically).
 */
export function ZodBody(schema: z.ZodType): MethodDecorator {
  return ApiBody({
    schema: z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>,
  });
}
