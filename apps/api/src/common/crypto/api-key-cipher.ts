import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { resolveEncryptionKey } from '../../config/env.js';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const ALGORITHM = 'aes-256-gcm';

/**
 * AES-256-GCM encryption for provider API keys (server-only).
 * Stored format: `v1.<iv>.<authTag>.<ciphertext>` (base64url segments).
 * Plaintext keys and the master key are never logged.
 */
@Injectable()
export class ApiKeyCipher {
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    this.key = resolveEncryptionKey({
      NODE_ENV: config.get<string>('NODE_ENV'),
      JWT_SECRET: config.get<string>('JWT_SECRET'),
      ENCRYPTION_KEY: config.get<string>('ENCRYPTION_KEY'),
    });
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key, iv, {
      authTagLength: TAG_BYTES,
    });
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return [
      VERSION,
      iv.toString('base64url'),
      tag.toString('base64url'),
      ciphertext.toString('base64url'),
    ].join('.');
  }

  decrypt(payload: string): string {
    try {
      const parts = payload.split('.');
      if (parts.length !== 4 || parts[0] !== VERSION) {
        throw new Error('bad format');
      }
      const iv = Buffer.from(parts[1] as string, 'base64url');
      const tag = Buffer.from(parts[2] as string, 'base64url');
      const ciphertext = Buffer.from(parts[3] as string, 'base64url');
      if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
        throw new Error('bad iv/tag');
      }
      const decipher = createDecipheriv(ALGORITHM, this.key, iv, {
        authTagLength: TAG_BYTES,
      });
      decipher.setAuthTag(tag);
      return Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      // Never leak key material, IVs or auth-tag details in the error.
      throw new Error('Failed to decrypt stored API key');
    }
  }
}
