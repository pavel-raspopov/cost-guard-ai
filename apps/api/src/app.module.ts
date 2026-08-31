import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { TelegramModule } from './modules/telegram/telegram.module.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), AuthModule, TelegramModule],

  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

