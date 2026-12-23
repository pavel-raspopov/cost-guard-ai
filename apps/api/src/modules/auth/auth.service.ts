import * as argon2 from 'argon2';
import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import type { RegisterInput } from '@costguard/shared';
import { DB } from '../../db/db.module.js';
import type { Db } from '../../db/client.js';
import { users, type User } from '../../db/schema.js';

/** Safe user shape used in sessions and responses (never the password hash). */
export interface AuthSessionUser {
  id: string;
  email: string | null;
  currency: string;
  timezone: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly jwtService: JwtService,
  ) {}

  private toSessionUser(row: User): AuthSessionUser {
    return {
      id: row.id,
      email: row.email,
      currency: row.currency,
      timezone: row.timezone,
    };
  }

  async register(input: RegisterInput): Promise<AuthSessionUser> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.db.query.users.findFirst({
      where: eq(users.email, email),
    });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }
    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });
    let row: User | undefined;
    try {
      [row] = await this.db
        .insert(users)
        .values({ email, passwordHash })
        .returning();
    } catch (err) {
      // Two concurrent registrations for the same email: the unique index wins.
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: unknown }).code === '23505'
      ) {
        throw new ConflictException('An account with this email already exists');
      }
      throw err;
    }
    if (!row) {
      throw new Error('Failed to create user');
    }
    return this.toSessionUser(row);
  }

  async validateUser(email: string, password: string): Promise<AuthSessionUser> {
    const normalizedEmail = email.trim().toLowerCase();
    const row = await this.db.query.users.findFirst({
      where: eq(users.email, normalizedEmail),
    });
    if (!row?.passwordHash) {
      // Same message for unknown email and missing password → no account enumeration.
      throw new UnauthorizedException('Invalid email or password');
    }
    const ok = await argon2.verify(row.passwordHash, password);
    if (!ok) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.toSessionUser(row);
  }

  async findById(id: string): Promise<AuthSessionUser | null> {
    const row = await this.db.query.users.findFirst({
      where: eq(users.id, id),
    });
    return row ? this.toSessionUser(row) : null;
  }

  async signSession(user: AuthSessionUser): Promise<string> {
    return this.jwtService.signAsync({ sub: user.id, email: user.email });
  }
}
