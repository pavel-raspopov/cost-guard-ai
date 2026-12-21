import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import {
  telegramAuthResponseSchema,
  telegramAuthSchema,
  type AuthUser,
} from '@costguard/shared';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../auth/auth.service';
import { TELEGRAM_SDK } from './telegram-sdk';

/**
 * Stand-in session shown in preview mode (Mini App opened outside Telegram).
 * Same shape as a real auth response user, but email is null.
 */
export const PREVIEW_USER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000000',
  email: null,
  currency: 'usd',
  timezone: 'UTC',
};

/**
 * TelegramService — signal store for the Mini App session.
 * Bootstrap posts the raw initData (signed by Telegram with the bot token) to
 * `/telegram/auth`; the API validates the HMAC server-side and starts the same
 * httpOnly `cg_token` session used by the web dashboard. Outside Telegram the
 * service enters preview mode with mock-friendly state and a visible banner.
 */
@Injectable({ providedIn: 'root' })
export class TelegramService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly sdk = inject(TELEGRAM_SDK);

  private readonly userSignal = signal<AuthUser | null>(null);
  /** Session user (real after initData auth, preview user outside Telegram). */
  readonly user = this.userSignal.asReadonly();

  private readonly previewSignal = signal(false);
  /** True when running outside Telegram or when initData auth failed. */
  readonly previewMode = this.previewSignal.asReadonly();

  private readonly tokenSignal = signal<string | null>(null);
  /**
   * Session JWT — held **in memory only** (never persisted). Defense in depth
   * for Telegram WebViews that block SameSite=Lax cookies cross-site: API calls
   * from the Mini App attach it via `authHeaders()`. Lost on reload is fine —
   * every launch re-runs `bootstrap()` with fresh signed initData.
   */
  readonly token = this.tokenSignal.asReadonly();

  private readonly statusSignal = signal<'connecting' | 'ready'>('connecting');
  readonly status = this.statusSignal.asReadonly();

  /** Authorization headers for Mini App API calls (empty until authenticated). */
  authHeaders(): Record<string, string> {
    const token = this.tokenSignal();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  /** Detect the Telegram environment and establish a session (or preview mode). */
  async bootstrap(): Promise<void> {
    const initData = await this.sdk.detect();
    if (!initData) {
      this.enterPreviewMode();
      return;
    }
    try {
      const body = telegramAuthSchema.parse({ initData });
      const res = await firstValueFrom(
        this.http.post<unknown>(`${this.baseUrl}/telegram/auth`, body, {
          withCredentials: true,
        }),
      );
      const parsed = telegramAuthResponseSchema.parse(res);
      this.userSignal.set(parsed.user);
      this.tokenSignal.set(parsed.token);
      this.previewSignal.set(false);
      this.statusSignal.set('ready');
    } catch {
      this.enterPreviewMode();
    }
  }

  private enterPreviewMode(): void {
    this.userSignal.set(PREVIEW_USER);
    this.previewSignal.set(true);
    this.tokenSignal.set(null);
    this.statusSignal.set('ready');
  }
}
