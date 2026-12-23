import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Query,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  createUsageEntrySchema,
  usageAggregatesResponseSchema,
  usageEntryResponseSchema,
  usageListQuerySchema,
  usageListResponseSchema,
  usageRangeQuerySchema,
  type CreateUsageEntryInput,
  type UsageAggregatesResponse,
  type UsageEntryResponse,
  type UsageListQuery,
  type UsageListResponse,
  type UsageRangeQuery,
} from '@costguard/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser as Identity } from '../../common/types.js';
import { ZodBody } from '../../common/utils/zod-openapi.js';
import { UsageService } from './usage.service.js';

@ApiTags('usage')
@Controller('usage')
@UseGuards(JwtAuthGuard)
export class UsageController {
  constructor(private readonly usageService: UsageService) {}

  private requireUser(identity: Identity | undefined): Identity {
    if (!identity) {
      throw new UnauthorizedException('Missing authentication token');
    }
    return identity;
  }

  @Get()
  @ApiOperation({ summary: 'List the current user’s usage transactions (newest first, paginated)' })
  async list(
    @CurrentUser() identity: Identity | undefined,
    @Query(new ZodValidationPipe(usageListQuerySchema)) query: UsageListQuery,
  ): Promise<UsageListResponse> {
    const user = this.requireUser(identity);
    return usageListResponseSchema.parse(await this.usageService.list(user.id, query));
  }

  @Get('aggregates')
  @ApiOperation({ summary: 'Spend aggregates by day, model, and provider' })
  async aggregates(
    @CurrentUser() identity: Identity | undefined,
    @Query(new ZodValidationPipe(usageRangeQuerySchema)) query: UsageRangeQuery,
  ): Promise<UsageAggregatesResponse> {
    const user = this.requireUser(identity);
    return usageAggregatesResponseSchema.parse(
      await this.usageService.aggregates(user.id, query),
    );
  }

  @Post()
  @ZodBody(createUsageEntrySchema)
  @ApiOperation({ summary: 'Create a manual usage entry' })
  async createManual(
    @CurrentUser() identity: Identity | undefined,
    @Body(new ZodValidationPipe(createUsageEntrySchema)) input: CreateUsageEntryInput,
  ): Promise<UsageEntryResponse> {
    const user = this.requireUser(identity);
    const transaction = await this.usageService.createManual(user.id, input);
    return usageEntryResponseSchema.parse({ transaction });
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Export usage transactions as CSV' })
  async exportCsv(
    @CurrentUser() identity: Identity | undefined,
    @Query(new ZodValidationPipe(usageRangeQuerySchema)) query: UsageRangeQuery,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const user = this.requireUser(identity);
    const { filename, csv } = await this.usageService.exportCsv(user.id, query);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return csv;
  }
}
