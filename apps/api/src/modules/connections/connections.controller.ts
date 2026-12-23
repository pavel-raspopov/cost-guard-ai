import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  connectionListResponseSchema,
  connectionResponseSchema,
  createConnectionSchema,
  syncConnectionResponseSchema,
  type ConnectionListResponse,
  type ConnectionResponse,
  type CreateConnectionInput,
  type SyncConnectionResponse,
} from '@costguard/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser as Identity } from '../../common/types.js';
import { ZodBody } from '../../common/utils/zod-openapi.js';
import { ConnectionsService } from './connections.service.js';

@ApiTags('connections')
@Controller('connections')
@UseGuards(JwtAuthGuard)
export class ConnectionsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  private requireUser(identity: Identity | undefined): Identity {
    if (!identity) {
      throw new UnauthorizedException('Missing authentication token');
    }
    return identity;
  }

  @Get()
  @ApiOperation({ summary: 'List the current user’s provider connections (keys never returned)' })
  async list(
    @CurrentUser() identity: Identity | undefined,
  ): Promise<ConnectionListResponse> {
    const user = this.requireUser(identity);
    const connections = await this.connectionsService.list(user.id);
    return connectionListResponseSchema.parse({ connections });
  }

  @Post()
  @ZodBody(createConnectionSchema)
  @ApiOperation({ summary: 'Add an OpenRouter key, encrypt it, and run the first sync' })
  async create(
    @CurrentUser() identity: Identity | undefined,
    @Body(new ZodValidationPipe(createConnectionSchema)) input: CreateConnectionInput,
  ): Promise<ConnectionResponse> {
    const user = this.requireUser(identity);
    const connection = await this.connectionsService.create(user.id, input);
    return connectionResponseSchema.parse({ connection });
  }

  @Post(':id/sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'Re-run the OpenRouter usage sync for a connection' })
  async sync(
    @CurrentUser() identity: Identity | undefined,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<SyncConnectionResponse> {
    const user = this.requireUser(identity);
    const result = await this.connectionsService.sync(user.id, id);
    return syncConnectionResponseSchema.parse(result);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a provider connection (usage history is kept)' })
  async remove(
    @CurrentUser() identity: Identity | undefined,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    const user = this.requireUser(identity);
    await this.connectionsService.remove(user.id, id);
  }
}
