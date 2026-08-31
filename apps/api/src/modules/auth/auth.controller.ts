import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  authResponseSchema,
  authUserSchema,
  loginSchema,
  registerSchema,
  type AuthResponse,
  type AuthUser,
  type LoginInput,
  type RegisterInput,
} from '@costguard/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AUTH_COOKIE, JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { SESSION_COOKIE_BASE } from '../../common/utils/session-cookie.js';
import { ZodBody } from '../../common/utils/zod-openapi.js';
import { parseDurationMs } from '../../common/utils/duration.js';
import type { AuthUser as Identity } from '../../common/types.js';
import { AuthService, type AuthSessionUser } from './auth.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post('register')
  @ZodBody(registerSchema)
  @ApiOperation({ summary: 'Create an account and start a session' })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) input: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const user = await this.authService.register(input);
    return this.startSession(res, user);
  }

  @Post('login')
  @ZodBody(loginSchema)
  @HttpCode(200)
  @ApiOperation({ summary: 'Exchange email + password for a session cookie' })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) input: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const user = await this.authService.validateUser(input.email, input.password);
    return this.startSession(res, user);
  }

  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Clear the session cookie' })
  logout(@Res({ passthrough: true }) res: Response): { ok: true } {
    res.clearCookie(AUTH_COOKIE, SESSION_COOKIE_BASE);
    return { ok: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Current authenticated user' })
  async me(
    @CurrentUser() identity: Identity | undefined,
  ): Promise<AuthUser> {
    if (!identity) {
      throw new UnauthorizedException('Missing authentication token');
    }
    // The JWT payload only carries { sub, email } — resolve the full session
    // user so the response matches the shared authUserSchema (currency,
    // timezone). The web client zod-parses this on session restore.
    const user = await this.authService.findById(identity.id);
    if (!user) {
      throw new UnauthorizedException('Session user no longer exists');
    }
    return authUserSchema.parse({
      id: user.id,
      email: user.email,
      currency: user.currency,
      timezone: user.timezone,
    });
  }

  private async startSession(
    res: Response,
    user: AuthSessionUser,
  ): Promise<AuthResponse> {
    const token = await this.authService.signSession(user);
    res.cookie(AUTH_COOKIE, token, {
      ...SESSION_COOKIE_BASE,
      maxAge: parseDurationMs(
        this.config.get<string>('JWT_EXPIRES_IN') ?? '7d',
      ),
    });
    return authResponseSchema.parse({ user, token });
  }
}
