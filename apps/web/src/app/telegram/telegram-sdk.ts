import { Injectable, InjectionToken } from '@angular/core';

/**
 * Adapter around @telegram-apps/sdk so services and tests never touch the SDK
 * singleton directly. `detect()` initializes the SDK when running inside
 * Telegram and returns the raw initData string; outside Telegram (or on any
 * SDK failure) it returns null so the app falls back to preview mode.
 *
 * The SDK is imported lazily (dynamic import): its module graph must not be
 * pulled into test bundles, and browser-only globals should only be touched
 * when actually running inside Telegram.
 */
export abstract class TelegramSdk {
  abstract detect(): Promise<string | null>;
}

@Injectable({ providedIn: 'root' })
export class TelegramSdkReal extends TelegramSdk {
  async detect(): Promise<string | null> {
    try {
      const sdk = await import('@telegram-apps/sdk');
      if (!sdk.isTMA()) {
        return null;
      }
      // Binds native event handling and --tg-theme-* CSS vars.
      sdk.init();
      return sdk.retrieveRawInitData() ?? null;
    } catch {
      return null;
    }
  }
}

export const TELEGRAM_SDK = new InjectionToken<TelegramSdk>('TELEGRAM_SDK', {
  factory: () => new TelegramSdkReal(),
});
