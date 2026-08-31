import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DbModule } from '../../db/db.module.js';
import { parseDurationSeconds } from '../../common/utils/duration.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({
  imports: [
    DbModule,
    JwtModule.registerAsync({
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: parseDurationSeconds(
            config.get<string>('JWT_EXPIRES_IN') ?? '7d',
          ),
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  // Exported for the Telegram auth module (04) and route guards elsewhere.
  exports: [JwtModule, AuthService],
})
export class AuthModule {}
