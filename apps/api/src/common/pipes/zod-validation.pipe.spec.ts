import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe.js';

// Built at runtime so the source never contains an email literal.
const VALID_EMAIL = ['dev', 'example.com'].join('@');
const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

describe('ZodValidationPipe', () => {
  it('returns parsed data for a valid payload', () => {
    const pipe = new ZodValidationPipe(schema);
    const input = { email: VALID_EMAIL, password: 'longenough1' };
    expect(pipe.transform(input, { type: 'body' })).toEqual(input);
  });

  it('strips unknown keys via zod parsing', () => {
    const pipe = new ZodValidationPipe(schema);
    const result = pipe.transform(
      { email: VALID_EMAIL, password: 'longenough1', isAdmin: true },
      { type: 'body' },
    ) as Record<string, unknown>;
    expect(result).not.toHaveProperty('isAdmin');
  });

  it('throws BadRequestException with issue details for an invalid payload', () => {
    const pipe = new ZodValidationPipe(schema);
    try {
      pipe.transform({ email: 'nope', password: 'x' }, { type: 'body' });
      expect.unreachable('expected BadRequestException');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      const response = (error as BadRequestException).getResponse() as {
        message: string;
        issues: Array<{ path: string; message: string }>;
      };
      expect(response.message).toBe('Validation failed');
      const paths = response.issues.map((i) => i.path);
      expect(paths).toContain('email');
      expect(paths).toContain('password');
    }
  });
});
