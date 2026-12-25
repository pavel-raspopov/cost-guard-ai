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
  budgetListResponseSchema,
  budgetResponseSchema,
  budgetStatusListResponseSchema,
  createBudgetSchema,
  updateBudgetSchema,
  type BudgetListResponse,
  type BudgetResponse,
  type BudgetStatusListResponse,
  type CreateBudgetInput,
  type UpdateBudgetInput,
} from '@costguard/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthUser as Identity } from '../../common/types.js';
import { ZodBody } from '../../common/utils/zod-openapi.js';
import { BudgetsService } from './budgets.service.js';

@ApiTags('budgets')
@Controller('budgets')
@UseGuards(JwtAuthGuard)
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {}

  private requireUser(identity: Identity | undefined): Identity {
    if (!identity) {
      throw new UnauthorizedException('Missing authentication token');
    }
    return identity;
  }

  @Get()
  @ApiOperation({
    summary: 'List the current user’s budgets (active first)',
  })
  async list(
    @CurrentUser() identity: Identity | undefined,
  ): Promise<BudgetListResponse> {
    const user = this.requireUser(identity);
    return budgetListResponseSchema.parse({
      budgets: await this.budgetsService.list(user.id),
    });
  }

  @Get('status')
  @ApiOperation({
    summary: 'Spend vs limit status for all budgets in the user timezone',
  })
  async status(
    @CurrentUser() identity: Identity | undefined,
  ): Promise<BudgetStatusListResponse> {
    const user = this.requireUser(identity);
    return budgetStatusListResponseSchema.parse(
      await this.budgetsService.status(user.id),
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one budget by id' })
  async get(
    @CurrentUser() identity: Identity | undefined,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<BudgetResponse> {
    const user = this.requireUser(identity);
    return budgetResponseSchema.parse({
      budget: await this.budgetsService.get(user.id, id),
    });
  }

  @Post()
  @ZodBody(createBudgetSchema)
  @ApiOperation({ summary: 'Create a budget' })
  async create(
    @CurrentUser() identity: Identity | undefined,
    @Body(new ZodValidationPipe(createBudgetSchema))
    input: CreateBudgetInput,
  ): Promise<BudgetResponse> {
    const user = this.requireUser(identity);
    return budgetResponseSchema.parse({
      budget: await this.budgetsService.create(user.id, input),
    });
  }

  @Patch(':id')
  @ZodBody(updateBudgetSchema)
  @ApiOperation({ summary: 'Partially update a budget' })
  async update(
    @CurrentUser() identity: Identity | undefined,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body(new ZodValidationPipe(updateBudgetSchema))
    input: UpdateBudgetInput,
  ): Promise<BudgetResponse> {
    const user = this.requireUser(identity);
    return budgetResponseSchema.parse({
      budget: await this.budgetsService.update(user.id, id, input),
    });
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a budget' })
  async remove(
    @CurrentUser() identity: Identity | undefined,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    const user = this.requireUser(identity);
    await this.budgetsService.remove(user.id, id);
  }
}
