import { describe, expect, it } from 'vitest';
import {
  PERIOD_OPTIONS,
  PROVIDER_OPTIONS,
  SCOPE_OPTIONS,
  STATUS_LABELS,
  STATUS_TONES,
  formatAlertTime,
  formatPeriodRange,
  limitInputValue,
  parseThresholdsInput,
  scopeLabel,
  scopeRefLabel,
  thresholdsInputValue,
} from './budget-format';

describe('budget-format', () => {
  it('exposes scope, period, provider and status label options', () => {
    expect(SCOPE_OPTIONS.map((option) => option.value)).toEqual(['total', 'provider', 'category']);
    expect(SCOPE_OPTIONS.map((option) => option.label)).toEqual([
      'All spend',
      'Provider',
      'Category',
    ]);
    expect(PERIOD_OPTIONS.map((option) => option.value)).toEqual(['monthly', 'weekly']);
    expect(PERIOD_OPTIONS.map((option) => option.label)).toEqual(['Monthly', 'Weekly']);
    expect(PROVIDER_OPTIONS.map((option) => option.label)).toEqual([
      'OpenRouter',
      'OpenAI',
      'Anthropic',
    ]);
    expect(STATUS_LABELS).toEqual({ ok: 'On track', warning: 'Warning', over: 'Over budget' });
    expect(STATUS_TONES).toEqual({ ok: 'accent', warning: 'warn', over: 'danger' });
  });

  it('labels scopes with human-readable refs and raw fallbacks', () => {
    expect(scopeLabel('total', null)).toBe('All spend');
    expect(scopeLabel('provider', 'openrouter')).toBe('Provider · OpenRouter');
    expect(scopeLabel('category', 'ai_tool')).toBe('Category · AI tool');
    expect(scopeLabel('provider', 'custom')).toBe('Provider · custom');
    expect(scopeLabel('category', 'unknown')).toBe('Category · unknown');
    expect(scopeRefLabel('total', 'x')).toBe('');
    expect(scopeRefLabel('provider', null)).toBe('');
  });

  it('prefills limit and threshold inputs', () => {
    expect(limitInputValue(100_000_000)).toBe('100');
    expect(limitInputValue(20_500_000)).toBe('20.5');
    expect(limitInputValue(1_000_001)).toBe('1.000001');
    expect(thresholdsInputValue([50, 80, 100])).toBe('50, 80, 100');
    expect(thresholdsInputValue([])).toBe('');
  });

  it('parses threshold input into raw integers and rejects bad tokens', () => {
    expect(parseThresholdsInput('50, 80, 100')).toEqual([50, 80, 100]);
    expect(parseThresholdsInput('80 50')).toEqual([80, 50]);
    expect(parseThresholdsInput('50,,80')).toEqual([50, 80]);
    expect(parseThresholdsInput('50, 50')).toEqual([50, 50]);
    expect(parseThresholdsInput('')).toBeNull();
    expect(parseThresholdsInput('  ')).toBeNull();
    expect(parseThresholdsInput('50, abc')).toBeNull();
    expect(parseThresholdsInput('50.5')).toBeNull();
    expect(parseThresholdsInput('1000')).toBeNull();
  });

  it('formats period ranges in UTC with year only outside the user current year', () => {
    const now = new Date('2026-12-25T10:00:00.000Z');
    expect(formatPeriodRange('2026-12-01', '2026-12-31', 'UTC', now)).toBe('Dec 1 – Dec 31');
    expect(formatPeriodRange('2027-01-01', '2027-01-31', 'UTC', now)).toBe(
      'Jan 1, 2027 – Jan 31, 2027',
    );
    expect(formatPeriodRange('2026-12-28', '2027-01-03', 'UTC', now)).toBe('Dec 28 – Jan 3, 2027');
    expect(formatPeriodRange('2026-12-01', 'not-a-day', 'UTC', now)).toBe('2026-12-01 – not-a-day');
  });

  it('formats alert timestamps in the user timezone and falls back on invalid input', () => {
    expect(formatAlertTime('2026-12-25T14:30:00.000Z', 'UTC')).toBe('Dec 25, 14:30');
    expect(formatAlertTime('not-a-date', 'UTC')).toBe('not-a-date');
  });
});
