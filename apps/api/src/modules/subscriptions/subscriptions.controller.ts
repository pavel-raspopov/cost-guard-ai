import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createSubscriptionSchema,
  subscriptionListResponseSchema,
  subscriptionResponseSchema,
  subscriptionRollupResponseSchema,
  updateSubscriptionSchema,
  type CreateSubscriptionInput,
  type SubscriptionListResponse,
  type SubscriptionResponse,
  type SubscriptionRollupResponse,
  type UpdateSubscriptionInput,
} from '@costguard/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser as Identity } from '../../common/types.js';
import { ZodBody } from '../../common/utils/zod-openapi.js';
import { SubscriptionsService } from './subscriptions.service.js';

@ApiTags('subscriptions')
@Controller('subscriptions')
@UseGuards(JwtAuthGuard)
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  private requireUser(identity: Identity | undefined): Identity {
    if (!identity) {
      throw new UnauthorizedException('Missing authentication token');
    }
    return identity;
  }

  @Get()
  @ApiOperation({
    summary: 'List the current user’s subscriptions (active first)',
  })
  async list(
    @CurrentUser() identity: Identity | undefined,
  ): Promise<SubscriptionListResponse> {
    const user = this.requireUser(identity);
    return subscriptionListResponseSchema.parse({
      subscriptions: await this.subscriptionsService.list(user.id),
    });
  }

  @Get('rollup')
  @ApiOperation({
    summary: 'Monthly µUSD rollup of active subscriptions (by category)',
  })
  async rollup(
    @CurrentUser() identity: Identity | undefined,
  ): Promise<SubscriptionRollupResponse> {
    const user = this.requireUser(identity);
    return subscriptionRollupResponseSchema.parse(
      await this.subscriptionsService.rollup(user.id),
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one subscription by id' })
  async get(
    @CurrentUser() identity: Identity | undefined,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<SubscriptionResponse> {
    const user = this.requireUser(identity);
    return subscriptionResponseSchema.parse({
      subscription: await this.subscriptionsService.get(user.id, id),
    });
  }

  @Post()
  @ZodBody(createSubscriptionSchema)
  @ApiOperation({ summary: 'Create a subscription' })
  async create(
    @CurrentUser() identity: Identity | undefined,
    @Body(new ZodValidationPipe(createSubscriptionSchema))
    input: CreateSubscriptionInput,
  ): Promise<SubscriptionResponse> {
    const user = this.requireUser(identity);
    return subscriptionResponseSchema.parse({
      subscription: await this.subscriptionsService.create(user.id, input),
    });
  }

  @Patch(':id')
  @ZodBody(updateSubscriptionSchema)
  @ApiOperation({
    summary: 'Partially update a subscription (nextRenewalAt: null clears it)',
  })
  async update(
    @CurrentUser() identity: Identity | undefined,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body(new ZodValidationPipe(updateSubscriptionSchema))
    input: UpdateSubscriptionInput,
  ): Promise<SubscriptionResponse> {
    const user = this.requireUser(identity);
    return subscriptionResponseSchema.parse({
      subscription: await this.subscriptionsService.update(user.id, id, input),
    });
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a subscription' })
  async remove(
    @CurrentUser() identity: Identity | undefined,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    const user = this.requireUser(identity);
    await this.subscriptionsService.remove(user.id, id);
  }
}
