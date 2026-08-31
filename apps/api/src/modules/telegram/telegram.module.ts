import { Module } from '@nestjs/common';
import { DbModule } from '../../db/db.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { TelegramController } from './telegram.controller.js';
import { TelegramService } from './telegram.service.js';

@Module({
  imports: [
    DbModule,
    // Reuses AuthService.signSession (JWT secret/expiry config) — see auth.module.ts exports.
    AuthModule,
  ],
  controllers: [TelegramController],
  providers: [TelegramService],
})
export class TelegramModule {}
