import { HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  AuthUser,
  authUserSchema,
  loginSchema,
  registerSchema,
  userResponseSchema,
} from '@costguard/shared';
import { catchError, firstValueFrom, map, of, throwError } from 'rxjs';

/**
 * Base URL of the API. Overridable in tests; dev default matches the API port
 * (CORS allows http://localhost:4200 with credentials).
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  factory: () => 'http://localhost:3000/api/v1',
});

/**
 * AuthService — signal store for the web session.
 * JWT rides in the httpOnly `cg_token` cookie; `withCredentials` is mandatory.
 * Responses are zod-parsed with the shared schemas before entering app state.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly router = inject(Router);

  private readonly userSignal = signal<AuthUser | null>(null);
  /** Currently authenticated user, or null. */
  readonly user = this.userSignal.asReadonly();

  /**
   * Fetch /auth/me; returns null only for a 401 (unauthenticated). Network,
   * server and contract/parse errors propagate so callers do not mistake an
   * outage or contract drift for a logged-out session.
   */
  me(): Promise<AuthUser | null> {
    return firstValueFrom(
      this.http
        .get<unknown>(`${this.baseUrl}/auth/me`, { withCredentials: true })
        .pipe(
          map((raw) => authUserSchema.parse(raw)),
          catchError((err: unknown) => {
            const status =
              err && typeof err === 'object' && 'status' in err
                ? Number((err as { status?: unknown }).status)
                : NaN;
            return status === 401 ? of(null) : throwError(() => err);
          }),
        ),
    ).then((user) => {
      this.userSignal.set(user);
      return user;
    });
  }

  async register(email: string, password: string): Promise<AuthUser> {
    const body = registerSchema.parse({ email, password });
    const res = await firstValueFrom(
      this.http.post<unknown>(`${this.baseUrl}/auth/register`, body, { withCredentials: true }),
    );
    const parsed = userResponseSchema.parse(res);
    this.userSignal.set(parsed.user);
    return parsed.user;
  }

  async login(email: string, password: string): Promise<AuthUser> {
    const body = loginSchema.parse({ email, password });
    const res = await firstValueFrom(
      this.http.post<unknown>(`${this.baseUrl}/auth/login`, body, { withCredentials: true }),
    );
    const parsed = userResponseSchema.parse(res);
    this.userSignal.set(parsed.user);
    return parsed.user;
  }

  async logout(): Promise<void> {
    await firstValueFrom(
      this.http
        .post<unknown>(`${this.baseUrl}/auth/logout`, {}, { withCredentials: true })
        .pipe(catchError(() => of(null))),
    );
    this.userSignal.set(null);
    try {
      await this.router.navigateByUrl('/login');
    } catch {
      // Navigation targets exist in the real app; ignore failures in bare test routers.
    }
  }
}
