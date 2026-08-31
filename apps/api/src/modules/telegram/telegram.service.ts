import {
  Inject,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { parse, validate } from '@telegram-apps/init-data-node';
import { DB } from '../../db/db.module.js';
import type { Db } from '../../db/client.js';
import { users, type User } from '../../db/schema.js';
import type { AuthSessionUser } from '../auth/auth.service.js';

/**
 * initData TTL in seconds. Telegram re-signs initData on every Mini App launch,
 * so the default 1-day freshness window of the library is appropriate.
 */
const INIT_DATA_MAX_AGE_SECONDS = 86_400;

/**
 * Validates Mini App initData server-side and upserts a telegram-only user.
 * The HMAC in `initData` is computed with the bot token, which never leaves
 * the server — a client cannot forge or replay-stale data past this window.
 */
@Injectable()
export class TelegramService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly config: ConfigService,
  ) {}

  async authenticate(rawInitData: string): Promise<AuthSessionUser> {
    const botToken = this.config.getOrThrow<string>('TELEGRAM_BOT_TOKEN');
    if (!botToken) {
      // Fail loudly on misconfiguration instead of a misleading 401.
      throw new InternalServerErrorException(
        'Telegram auth is not configured (TELEGRAM_BOT_TOKEN is empty)',
      );
    }
    try {
      validate(rawInitData, botToken, { expiresIn: INIT_DATA_MAX_AGE_SECONDS });
    } catch {
      throw new UnauthorizedException('Invalid or expired Telegram initData');
    }
    const initData = parse(rawInitData);
    if (!initData.user) {
      throw new UnauthorizedException('Telegram initData contains no user');
    }
    const existing = await this.db.query.users.findFirst({
      where: eq(users.telegramUserId, initData.user.id),
    });
    if (existing) {
      return this.toSessionUser(existing);
    }
    try {
      const [row] = await this.db
        .insert(users)
        .values({ telegramUserId: initData.user.id })
        .returning();
      return this.toSessionUser(row);
    } catch {
      // Concurrent first-auth: the unique index on telegram_user_id may have
      // been hit between lookup and insert — re-read the winning row.
      const raced = await this.db.query.users.findFirst({
        where: eq(users.telegramUserId, initData.user.id),
      });
      if (raced) {
        return this.toSessionUser(raced);
      }
      throw new InternalServerErrorException('Could not create the Telegram user');
    }
  }

  private toSessionUser(row: User): AuthSessionUser {
    return {
      id: row.id,
      email: row.email,
      currency: row.currency,
      timezone: row.timezone,
    };
  }
}
