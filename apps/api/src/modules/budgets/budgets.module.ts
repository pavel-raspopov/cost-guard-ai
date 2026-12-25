import { Module } from '@nestjs/common';
import { DbModule } from '../../db/db.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BudgetsController } from './budgets.controller.js';
import { BudgetsService } from './budgets.service.js';

@Module({
  imports: [DbModule, AuthModule],
  controllers: [BudgetsController],
  providers: [BudgetsService],
  exports: [BudgetsService],
})
export class BudgetsModule {}
