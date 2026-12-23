import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { usdToMicroUsd } from '@costguard/shared';
import { z } from 'zod';

const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
const REQUEST_TIMEOUT_MS = 10_000;

const usageValueSchema = z.union([
  z.number().finite().min(0),
  z.string().regex(/^\d+(?:\.\d+)?$/, 'Invalid usage value'),
]);

const keyResponseSchema = z.object({
  data: z.object({
    usage: usageValueSchema,
  }),
});

export interface KeyUsageSnapshot {
  /** Cumulative all-time usage in integer µUSD. */
  snapshotMicroUsd: number;
  /** Normalized USD decimal string (≤ 6 dp). */
  rawUsage: string;
}

/** Normalize OpenRouter usage (number or decimal string) to a ≤6dp USD string. */
function toUsdString(value: number | string): string {
  if (typeof value === 'number') {
    return value.toFixed(6);
  }
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new Error('Invalid usage value');
  const frac = (match[2] ?? '').slice(0, 6).padEnd(6, '0');
  return `${match[1]}.${frac}`;
}

@Injectable()
export class OpenRouterClient {
  private readonly baseUrl: string;

  constructor(config: ConfigService) {
    const configured = config.get<string>('OPENROUTER_BASE_URL') ?? DEFAULT_BASE_URL;
    this.baseUrl = configured.replace(/\/+$/, '');
  }

  /**
   * GET /api/v1/key with the decrypted user key.
   * Never logs or includes the key in thrown errors.
   */
  async getKeyUsage(apiKey: string): Promise<KeyUsageSnapshot> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/key`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Could not reach OpenRouter. Try sync again in a moment.',
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new UnprocessableEntityException('OpenRouter rejected the API key');
    }
    if (response.status === 429 || response.status >= 500) {
      throw new BadGatewayException(
        'OpenRouter is temporarily unavailable. Try sync again in a moment.',
      );
    }
    if (!response.ok) {
      throw new BadGatewayException('OpenRouter returned an unexpected response');
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BadGatewayException('OpenRouter returned an invalid response');
    }

    const parsed = keyResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadGatewayException('OpenRouter returned an invalid response');
    }

    try {
      const rawUsage = toUsdString(parsed.data.data.usage);
      return { snapshotMicroUsd: usdToMicroUsd(rawUsage), rawUsage };
    } catch {
      throw new BadGatewayException('OpenRouter returned an invalid response');
    }
  }
}
