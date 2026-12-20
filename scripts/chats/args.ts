import { parseArgs } from 'node:util';

export const USAGE = 'Usage: npm run chats:export -- [--since YYYY-MM-DD]';

/** --since as the start of that day in UTC, or null for everything. */
export function parseExportArgs(argv: string[]): { since: string | null } {
  const { values } = parseArgs({ args: argv, options: { since: { type: 'string' } } });
  const { since } = values;
  if (since === undefined) return { since: null };
  const day = new Date(`${since}T00:00:00Z`);
  // new Date() rolls 30 February over to March, so compare with the input.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || Number.isNaN(day.getTime()) || !day.toISOString().startsWith(since)) {
    throw new Error(`--since must be a date such as 2026-12-01. ${USAGE}`);
  }
  return { since: day.toISOString() };
}
