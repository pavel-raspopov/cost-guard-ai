import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  authResponseSchema,
  telegramAuthSchema,
  type AuthResponse,
  type TelegramAuthInput,
} from '@costguard/shared';
import { AUTH_COOKIE } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { SESSION_COOKIE_BASE } from '../../common/utils/session-cookie.js';
import { ZodBody } from '../../common/utils/zod-openapi.js';
import { parseDurationMs } from '../../common/utils/duration.js';
import { AuthService } from '../auth/auth.service.js';
import { TelegramService } from './telegram.service.js';

@ApiTags('telegram')
@Controller('telegram')
export class TelegramController {
  constructor(
    private readonly telegramService: TelegramService,
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post('auth')
  @ZodBody(telegramAuthSchema)
  @HttpCode(200)
  @ApiOperation({ summary: 'Validate Telegram Mini App initData and start a session' })
  async auth(
    @Body(new ZodValidationPipe(telegramAuthSchema)) input: TelegramAuthInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const user = await this.telegramService.authenticate(input.initData);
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
