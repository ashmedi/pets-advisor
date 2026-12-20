import { describe, expect, it } from 'vitest';
import { parseExportArgs } from '../scripts/chats/args.js';

describe('chats:export arguments', () => {
  it('takes an optional day, as its start in UTC', () => {
    expect(parseExportArgs([])).toEqual({ since: null });
    expect(parseExportArgs(['--since', '2026-12-01'])).toEqual({ since: '2026-12-01T00:00:00.000Z' });
  });

  it.each([['--since', 'yesterday'], ['--since', '2026-02-30'], ['--from', '2026-12-01'], ['2026-12-01']])(
    'rejects %s %s',
    (...argv) => {
      expect(() => parseExportArgs(argv.filter(Boolean))).toThrow();
    },
  );
});
