import {
  Controller,
  Get,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  alertListQuerySchema,
  alertListResponseSchema,
  type AlertListQuery,
  type AlertListResponse,
} from '@costguard/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser as Identity } from '../../common/types.js';
import { AlertsService } from './alerts.service.js';

@ApiTags('alerts')
@Controller('alerts')
@UseGuards(JwtAuthGuard)
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  private requireUser(identity: Identity | undefined): Identity {
    if (!identity) {
      throw new UnauthorizedException('Missing authentication token');
    }
    return identity;
  }

  @Get()
  @ApiOperation({
    summary: 'List the current user’s alert history (newest first)',
  })
  async list(
    @CurrentUser() identity: Identity | undefined,
    @Query(new ZodValidationPipe(alertListQuerySchema)) query: AlertListQuery,
  ): Promise<AlertListResponse> {
    const user = this.requireUser(identity);
    return alertListResponseSchema.parse({
      alerts: await this.alertsService.list(user.id, query.limit),
    });
  }
}
