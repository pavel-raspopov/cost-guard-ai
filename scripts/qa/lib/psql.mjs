import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

/** Run a SQL query against the dev Postgres container (single-value output). */
export function sql(root, query) {
  const out = execFileSync(
    'docker',
    [
      'compose',
      '-f',
      'infra/docker/compose.yml',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'costguard',
      '-d',
      'costguard',
      '-t',
      '-A',
      '-F',
      '|',
      '-c',
      query,
    ],
    { cwd: resolve(root), encoding: 'utf8' },
  );
  return out
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}
