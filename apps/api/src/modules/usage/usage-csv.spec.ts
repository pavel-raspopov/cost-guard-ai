import { describe, expect, it } from 'vitest';
import { toUsageCsv, USAGE_CSV_HEADER, type UsageCsvRow } from './usage-csv.js';

const HEADER_LINE =
  'occurred_at,provider,model,source,tokens_prompt,tokens_completion,cost_usd,note';

function row(overrides: Partial<UsageCsvRow> = {}): UsageCsvRow {
  return {
    occurredAt: new Date('2026-12-23T10:00:00.000Z'),
    provider: 'openai',
    model: 'gpt-4o',
    source: 'manual',
    tokensPrompt: 100,
    tokensCompletion: 50,
    costUsd: '1.250000',
    note: 'ok',
    ...overrides,
  };
}

describe('USAGE_CSV_HEADER', () => {
  it('declares the documented columns', () => {
    expect([...USAGE_CSV_HEADER]).toEqual([
      'occurred_at',
      'provider',
      'model',
      'source',
      'tokens_prompt',
      'tokens_completion',
      'cost_usd',
      'note',
    ]);
  });
});

describe('toUsageCsv', () => {
  it('returns only the header line with CRLF when there are no rows', () => {
    expect(toUsageCsv([])).toBe(`${HEADER_LINE}\r\n`);
  });

  it('emits header + data rows with CRLF endings', () => {
    const csv = toUsageCsv([row(), row({ model: 'claude-3-5', source: 'api_sync' })]);
    const lines = csv.split('\r\n');
    expect(lines).toEqual([
      HEADER_LINE,
      '2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,ok',
      '2026-12-23T10:00:00.000Z,openai,claude-3-5,api_sync,100,50,1.250000,ok',
      '',
    ]);
    expect(csv).not.toMatch(/(?<!\r)\n/);
  });

  it('renders null model and note as empty cells', () => {
    const csv = toUsageCsv([row({ model: null, note: null })]);
    expect(csv).toBe(
      `${HEADER_LINE}\r\n2026-12-23T10:00:00.000Z,openai,,manual,100,50,1.250000,\r\n`,
    );
  });

  it('quotes cells containing comma, quote, or newline per RFC-4180', () => {
    const csv = toUsageCsv([
      row({ note: 'a,b' }),
      row({ note: 'say "hi"' }),
      row({ note: 'line1\nline2' }),
      row({ note: 'cr\rhere' }),
    ]);
    const lines = csv.slice(HEADER_LINE.length + 2).split('\r\n');
    expect(lines[0]).toBe(
      '2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,"a,b"',
    );
    expect(lines[1]).toBe(
      '2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,"say ""hi"""',
    );
    expect(lines[2]).toBe(
      '2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,"line1\nline2"',
    );
    expect(lines.slice(3).join('\r\n')).toBe(
      '2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,"cr\rhere"\r\n',
    );
  });

  it('prefixes formula-like text cells with a single quote', () => {
    const csv = toUsageCsv([
      row({ note: '=SUM(A1)' }),
      row({ model: '-cmd' }),
      row({ note: '+1' }),
      row({ note: '@cmd' }),
    ]);
    const lines = csv.slice(HEADER_LINE.length + 2).split('\r\n');
    expect(lines[0]).toBe(
      "2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,'=SUM(A1)",
    );
    expect(lines[1]).toBe(
      "2026-12-23T10:00:00.000Z,openai,'-cmd,manual,100,50,1.250000,ok",
    );
    expect(lines[2]).toBe(
      "2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,'+1",
    );
    expect(lines[3]).toBe(
      "2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,'@cmd",
    );
  });

  it('quotes formula-prefixed cells that also contain separators', () => {
    const csv = toUsageCsv([
      row({ note: '=HYPERLINK("x","y"), "z"' }),
      row({ note: '\t=tab' }),
      row({ note: '  =spaced' }),
    ]);
    const lines = csv.slice(HEADER_LINE.length + 2).split('\r\n');
    expect(lines[0]).toBe(
      '2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,"\'=HYPERLINK(""x"",""y""), ""z"""',
    );
    expect(lines[1]).toBe(
      "2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,'\t=tab",
    );
    expect(lines[2]).toBe(
      "2026-12-23T10:00:00.000Z,openai,gpt-4o,manual,100,50,1.250000,'  =spaced",
    );
  });

  it('passes the cost_usd string through verbatim', () => {
    const csv = toUsageCsv([row({ costUsd: '0.000001' }), row({ costUsd: '123456.789012' })]);
    expect(csv).toContain(',0.000001,');
    expect(csv).toContain(',123456.789012,');
  });
});
