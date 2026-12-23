import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { ApiKeyCipher } from './api-key-cipher.js';

const KEY_HEX = '11'.repeat(32);
const PLAINTEXT = ['sk', 'or', 'v1', 'test-fixture-key'].join('-');

function makeCipher(overrides: Record<string, unknown> = {}): ApiKeyCipher {
  return new ApiKeyCipher(
    new ConfigService({
      NODE_ENV: 'test',
      JWT_SECRET: 'j'.repeat(48),
      ENCRYPTION_KEY: KEY_HEX,
      ...overrides,
    }),
  );
}

describe('ApiKeyCipher (AES-256-GCM)', () => {
  it('round-trips a key without storing the plaintext', () => {
    const cipher = makeCipher();
    const encrypted = cipher.encrypt(PLAINTEXT);
    expect(encrypted).not.toContain(PLAINTEXT);
    expect(encrypted).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(cipher.decrypt(encrypted)).toBe(PLAINTEXT);
  });

  it('uses a fresh random IV per encryption', () => {
    const cipher = makeCipher();
    const a = cipher.encrypt(PLAINTEXT);
    const b = cipher.encrypt(PLAINTEXT);
    expect(a).not.toBe(b);
    expect(cipher.decrypt(a)).toBe(PLAINTEXT);
    expect(cipher.decrypt(b)).toBe(PLAINTEXT);
  });

  it('fails on a tampered ciphertext or auth tag', () => {
    const cipher = makeCipher();
    const [version, iv, tag, body] = cipher.encrypt(PLAINTEXT).split('.') as [
      string,
      string,
      string,
      string,
    ];
    const flipped = body.slice(0, -2) + (body.endsWith('A') ? 'BB' : 'AA');
    expect(() => cipher.decrypt([version, iv, tag, flipped].join('.'))).toThrow(
      /decrypt/i,
    );
    const badTag = tag.slice(0, -2) + (tag.endsWith('A') ? 'BB' : 'AA');
    expect(() => cipher.decrypt([version, iv, badTag, body].join('.'))).toThrow(
      /decrypt/i,
    );
  });

  it('fails with a different key', () => {
    const encrypted = makeCipher().encrypt(PLAINTEXT);
    const other = makeCipher({ ENCRYPTION_KEY: '22'.repeat(32) });
    expect(() => other.decrypt(encrypted)).toThrow(/decrypt/i);
  });

  it('rejects malformed payloads', () => {
    const cipher = makeCipher();
    expect(() => cipher.decrypt('plain-text-key')).toThrow(/decrypt/i);
    expect(() => cipher.decrypt('v1.only.two')).toThrow(/decrypt/i);
    expect(() => cipher.decrypt('v2.' + cipher.encrypt(PLAINTEXT).slice(3))).toThrow(
      /decrypt/i,
    );
  });

  it('uses the dev JWT_SECRET-derived key when ENCRYPTION_KEY is unset', () => {
    const cipher = new ApiKeyCipher(
      new ConfigService({ NODE_ENV: 'test', JWT_SECRET: 'j'.repeat(48) }),
    );
    const encrypted = cipher.encrypt(PLAINTEXT);
    expect(cipher.decrypt(encrypted)).toBe(PLAINTEXT);
    const explicit = makeCipher({ ENCRYPTION_KEY: KEY_HEX });
    expect(() => explicit.decrypt(encrypted)).toThrow(/decrypt/i);
  });
});
