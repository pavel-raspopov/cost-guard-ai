import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  authUserSchema,
  loginSchema,
  registerSchema,
  userResponseSchema,
  type AuthUser,
  type LoginInput,
  type RegisterInput,
  type UserResponse,
} from '@costguard/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AUTH_COOKIE, JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { isRegistrationEnabled } from '../../config/env.js';
import {
  sessionCookieClearOptions,
  sessionCookieOptions,
} from '../../common/utils/session-cookie.js';
import { ZodBody } from '../../common/utils/zod-openapi.js';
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
  @ApiOperation({ summary: 'Create an account and start a session (cookie only)' })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) input: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<UserResponse> {
    if (!isRegistrationEnabled(this.config)) {
      throw new NotFoundException('Registration is disabled');
    }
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
  ): Promise<UserResponse> {
    const user = await this.authService.validateUser(input.email, input.password);
    return this.startSession(res, user);
  }

  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Clear the session cookie' })
  logout(@Res({ passthrough: true }) res: Response): { ok: true } {
    res.clearCookie(AUTH_COOKIE, sessionCookieClearOptions(this.config));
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
  ): Promise<UserResponse> {
    const token = await this.authService.signSession(user);
    res.cookie(AUTH_COOKIE, token, sessionCookieOptions(this.config));
    // Web sessions ride only in the httpOnly cookie — never in the JSON body.
    return userResponseSchema.parse({ user });
  }
}
