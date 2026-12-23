import { Module } from '@nestjs/common';
import { ApiKeyCipher } from '../../common/crypto/api-key-cipher.js';
import { DbModule } from '../../db/db.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ConnectionsController } from './connections.controller.js';
import { ConnectionsService } from './connections.service.js';
import { OpenRouterClient } from './openrouter.client.js';

@Module({
  imports: [DbModule, AuthModule],
  controllers: [ConnectionsController],
  providers: [ConnectionsService, ApiKeyCipher, OpenRouterClient],
  exports: [ConnectionsService],
})
export class ConnectionsModule {}
