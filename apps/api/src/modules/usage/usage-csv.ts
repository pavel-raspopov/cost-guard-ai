export const USAGE_CSV_HEADER = [
  'occurred_at',
  'provider',
  'model',
  'source',
  'tokens_prompt',
  'tokens_completion',
  'cost_usd',
  'note',
] as const;

export interface UsageCsvRow {
  occurredAt: Date;
  provider: string;
  model: string | null;
  source: string;
  tokensPrompt: number;
  tokensCompletion: number;
  costUsd: string;
  note: string | null;
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function csvCell(value: string | number | null): string {
  if (value === null) return '';
  let text = String(value);
  if (FORMULA_PREFIX.test(text.trimStart())) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toUsageCsv(rows: readonly UsageCsvRow[]): string {
  const lines = [USAGE_CSV_HEADER.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.occurredAt.toISOString(),
        row.provider,
        row.model,
        row.source,
        row.tokensPrompt,
        row.tokensCompletion,
        row.costUsd,
        row.note,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}
